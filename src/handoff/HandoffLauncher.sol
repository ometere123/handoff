// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Initializable} from "@openzeppelin-contracts-upgradeable/proxy/utils/Initializable.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "solady/utils/ReentrancyGuard.sol";

import {IPortal, IPortalTypes} from "src/flap/IPortal.sol";
import {IStrategy} from "src/flap/IStrategy.sol";
import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {LauncherBase} from "src/flap/LauncherBase.sol";
import {LauncherDescription} from "src/flap/LauncherHelper.sol";
import {LaunchExtensionHelper} from "src/flap/LaunchExtensionHelper.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";

import {HandoffTerms} from "./HandoffTerms.sol";
import {HandoffVault} from "./HandoffVault.sol";

/// @title HandoffLauncher
/// @notice Sells a fixed number of equal donor tickets. The last ticket launches the token on Flap: half the raise
///         seeds the pool, and the other half goes to a vault that only the approved recipients can draw from.
///         Donors share half the token supply equally. If the sale does not fill in time, every donor is refunded.
///         The organiser cannot withdraw anything.
/// @dev One immutable clone per cause, created through `Portal.newLauncher`.
contract HandoffLauncher is LauncherBase, Initializable, ReentrancyGuard, IStrategy {
    using SafeERC20 for IERC20;

    uint256 public constant TOTAL_SUPPLY = 1_000_000 ether;
    uint256 public constant POOL_TOKEN = TOTAL_SUPPLY / 2;
    uint256 public constant DONOR_TOKEN = TOTAL_SUPPLY - POOL_TOKEN;
    uint16 public constant TAX_BPS = 300;
    /// @dev Flap takes its share of the tax first; these two split the rest.
    uint16 public constant VAULT_BPS = 8_000;
    uint16 public constant BURN_BPS = 2_000;

    address public organiser;
    address public vaultFactory;
    address public charity;
    IERC20 public quoteToken;
    uint256 public ticketPrice;
    uint32 public ticketCount;
    uint32 public ticketsSold;
    uint32 public passCount;
    uint64 public saleDeadline;
    uint256 public passRoot;
    bytes32 public launchSalt;
    string public name;
    string public symbol;
    string public meta;

    mapping(address donor => uint32 tickets) public ticketsOf;
    mapping(address donor => bool done) public tokensClaimed;

    /// @notice True only while the Portal launch call is running. The vault factory reads it.
    bool public launching;
    bool public launched;
    bool internal distributionInitialized;
    address public token;
    address public pool;
    address public vault;

    event TicketBought(address indexed donor, uint32 ticketsSold);
    event Launched(address indexed token, address indexed pool, address indexed vault, uint256 toRecipients);
    event TokensClaimed(address indexed donor, uint256 amount);
    event Refunded(address indexed donor, uint256 amount);

    error InvalidConfig();
    error SaleClosed();
    error QuoteShortfall();
    error RefundUnavailable();
    error NothingToRefund();
    error NotLaunched();
    error NothingToClaim();
    error UnauthorizedDistribution();

    constructor() {
        _disableInitializers();
    }

    /// @dev `msg.value` must be exactly the Portal's salt lock fee. The factory has already checked the terms and
    ///      the charity's signature.
    function initialize(address organiser_, address vaultFactory_, HandoffTerms calldata t)
        external
        payable
        initializer
    {
        organiser = organiser_;
        vaultFactory = vaultFactory_;
        charity = t.charity;
        quoteToken = IERC20(t.quoteToken);
        ticketPrice = t.ticketPrice;
        ticketCount = t.ticketCount;
        saleDeadline = uint64(block.timestamp + t.saleDuration);
        passRoot = t.passRoot;
        passCount = t.passCount;
        launchSalt = t.salt;
        name = t.name;
        symbol = t.symbol;
        meta = t.meta;

        // The Launcher locks the salt itself, so the Portal records it as the locker.
        IPortal hub = IPortal(_getHub());
        uint256 fee = hub.SALT_LOCK_FEE();
        if (msg.value != fee) revert InvalidConfig();
        hub.lockSalt{value: fee}(t.salt, uint8(IPortalTypes.LaunchKind.DIRECT_V2_POOL_TAX));
    }

    function _getHub() internal view override returns (address) {
        return LaunchVaultAddresses.hub();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Sale
    // ─────────────────────────────────────────────────────────────────────────

    /// @notice Give one ticket's worth. The ticket that fills the sale launches the token in the same transaction.
    function buyTicket() external nonReentrant {
        if (launched || ticketsSold == ticketCount || block.timestamp >= saleDeadline) revert SaleClosed();

        ticketsOf[msg.sender] += 1;
        uint32 sold = ++ticketsSold;
        emit TicketBought(msg.sender, sold);

        uint256 before_ = quoteToken.balanceOf(address(this));
        quoteToken.safeTransferFrom(msg.sender, address(this), ticketPrice);
        if (quoteToken.balanceOf(address(this)) - before_ != ticketPrice) revert QuoteShortfall();

        if (sold == ticketCount) _launch();
    }

    /// @notice Take your money back if the sale did not fill before the deadline.
    function refund() external nonReentrant {
        if (launched || block.timestamp < saleDeadline) revert RefundUnavailable();
        uint256 amount = uint256(ticketsOf[msg.sender]) * ticketPrice;
        if (amount == 0) revert NothingToRefund();

        ticketsSold -= ticketsOf[msg.sender];
        ticketsOf[msg.sender] = 0;
        emit Refunded(msg.sender, amount);
        quoteToken.safeTransfer(msg.sender, amount);
    }

    /// @notice A donor's equal share of the coins, per ticket.
    function claimTokens() external nonReentrant {
        if (!launched) revert NotLaunched();
        uint256 tickets = ticketsOf[msg.sender];
        if (tickets == 0 || tokensClaimed[msg.sender]) revert NothingToClaim();

        tokensClaimed[msg.sender] = true;
        uint256 amount = DONOR_TOKEN * tickets / ticketCount;
        emit TokensClaimed(msg.sender, amount);
        IERC20(token).safeTransfer(msg.sender, amount);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Launch
    // ─────────────────────────────────────────────────────────────────────────

    function _launch() private {
        uint256 raised = ticketPrice * ticketCount;
        uint256 poolQuote = raised / 2;
        IPortalTypes.CreateTaxTokenParams memory p = _buildParams(poolQuote);
        Distribution memory dist = Distribution({
            target: DistributionTarget.EXPLICIT, strategy: address(this), amount: uint128(DONOR_TOKEN), configData: ""
        });
        IPortalTypes.CreatorBuyParams memory noBuy;

        address hub = _getHub();
        quoteToken.forceApprove(hub, poolQuote);
        launching = true;
        (address token_, address pool_) = IPortal(hub).launchTaxTokenV2(p, dist, noBuy);
        launching = false;
        quoteToken.forceApprove(hub, 0);

        launched = true;
        token = token_;
        pool = pool_;
        (address vault_,) = IPortal(hub).getLaunchVault(token_);
        vault = vault_;

        // The recipients' half leaves this contract in the same transaction, and round 1 opens.
        uint256 toRecipients = raised - poolQuote;
        emit Launched(token_, pool_, vault_, toRecipients);
        quoteToken.safeTransfer(vault_, toRecipients);
        HandoffVault(payable(vault_)).openRound();
    }

    /// @inheritdoc IStrategy
    function initializeDistribution(address token_, uint256 amount, bytes calldata, bytes32) external override onlyHub {
        if (!launching || distributionInitialized) revert UnauthorizedDistribution();
        if (token_ == address(0) || amount != DONOR_TOKEN) revert InvalidConfig();
        distributionInitialized = true;
        token = token_;
        IERC20(token_).safeTransferFrom(msg.sender, address(this), amount);
        emit FlapDistributionInitialized(token_, amount);
    }

    function _buildParams(uint256 poolQuote) private view returns (IPortalTypes.CreateTaxTokenParams memory p) {
        p.name = name;
        p.symbol = symbol;
        p.meta = meta;
        p.totalSupply = TOTAL_SUPPLY;
        p.salt = launchSalt;
        p.quoteToken = address(quoteToken);
        p.poolQuote = poolQuote;
        p.poolToken = POOL_TOKEN;
        p.buyTaxRate = TAX_BPS;
        p.sellTaxRate = TAX_BPS;
        p.taxDuration = 365 days;
        p.antiFarmerDuration = 1 days;
        p.feeConfigs = _feeConfigs();
        (p.extensionID, p.extensionData) = LaunchExtensionHelper.encodeCreator(organiser);
    }

    function _feeConfigs() private view returns (IPortalTypes.FeeConfig[] memory fees) {
        fees = new IPortalTypes.FeeConfig[](2);
        fees[0] = IPortalTypes.FeeConfig({
            feeType: IPortalTypes.FeeSlotType.VAULT,
            bps: VAULT_BPS,
            configData: abi.encode(
                IPortalTypes.FeeConfigVault({vaultFactory: vaultFactory, vaultData: abi.encode(address(this))})
            )
        });
        fees[1] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: BURN_BPS, configData: ""});
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Display
    // ─────────────────────────────────────────────────────────────────────────

    /// @inheritdoc LauncherBase
    function _description() internal view override returns (LauncherDescription memory d) {
        d.name = name;
        d.symbol = symbol;
        d.quoteToken = address(quoteToken);
        d.targetRaise = ticketPrice * ticketCount;
        d.poolTokenRatio = (POOL_TOKEN * 1e18) / TOTAL_SUPPLY;
        d.titleZh = unicode"Handoff 公益发射";
        d.titleEn = "Handoff cause launch";
        d.summaryZh =
            unicode"这是捐款，不是投资。募集款的一半进入流动池，另一半锁入金库，由慈善机构批准的匿名受助人平均领取。捐款人平分 50% 的代币。募集未满则全额退款。发起人无法提取任何资金。代币可能归零。";
        d.summaryEn =
            "A donation, not an investment. Half the raise seeds the pool; half is locked for anonymous recipients approved by the charity, in equal shares. Donors split 50% of the supply. Refund if the sale does not fill. The organiser can withdraw nothing. The coin can lose all value.";
    }
}
