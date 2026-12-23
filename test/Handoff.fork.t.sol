// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {LibClone} from "solady/utils/LibClone.sol";

import {IPortal} from "src/flap/IPortal.sol";
import {LaunchVaultAddresses} from "src/flap/LaunchVaultAddresses.sol";
import {HandoffTerms} from "../src/handoff/HandoffTerms.sol";
import {HandoffLauncher} from "../src/handoff/HandoffLauncher.sol";
import {HandoffLauncherFactory} from "../src/handoff/HandoffLauncherFactory.sol";
import {HandoffVault} from "../src/handoff/HandoffVault.sol";
import {HandoffVaultFactory} from "../src/handoff/HandoffVaultFactory.sol";
import {Spike1Config, ITestUSD} from "../script/Spike1Config.sol";
import {Spike3Config, IRouter} from "../script/Spike3Config.sol";

/// @notice The Launcher and Vault against a fork of the live testnet Portal: nothing on Flap's side is mocked or
///         opened by an admin. Claims are tested with real proofs in `HandoffVault.t.sol`.
contract HandoffForkTest is Test {
    uint256 internal constant PRICE = 320 ether;
    uint32 internal constant TICKETS = 10;

    IPortal internal portal = IPortal(Spike1Config.PORTAL);
    IERC20 internal usd = IERC20(Spike1Config.TEST_USD);
    HandoffVaultFactory internal vaultFactory;
    HandoffLauncherFactory internal factory;
    address internal organiser = address(uint160(0xC0DE0001));
    address internal charity;
    uint256 internal charityKey;
    uint256 internal fee;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        (charity, charityKey) = makeAddrAndKey("handoff-test-charity");

        // Each factory names the other, so the Launcher factory's address is worked out first.
        address predicted = vm.computeCreateAddress(address(this), vm.getNonce(address(this)) + 2);
        ISemaphoreVerifier verifier = ISemaphoreVerifier(address(new SemaphoreVerifier()));
        vaultFactory = new HandoffVaultFactory(predicted, verifier);
        factory = new HandoffLauncherFactory(address(vaultFactory));
        assertEq(address(factory), predicted);
        vm.deal(organiser, 1 ether);
        // Read once: inside a test, a call made after `expectRevert` would be the one it checks.
        fee = portal.SALT_LOCK_FEE();
    }

    // ─────────────────────────────────────────────────────────────────────────

    function test_theLastTicketLaunchesAndLocksHalfForRecipients() public {
        HandoffLauncher sale = _create(_terms("full"));
        uint256 organiserUsd = usd.balanceOf(organiser);
        for (uint160 i; i < TICKETS; ++i) {
            _buy(sale, _donor(i));
        }

        assertTrue(sale.launched());
        address token = sale.token();
        assertEq(usd.balanceOf(sale.pool()), 1_600 ether, "half to the pool");
        assertEq(IERC20(token).balanceOf(sale.pool()), 500_000 ether, "half the supply in the pool");
        assertEq(usd.balanceOf(address(sale)), 0, "the launcher keeps no money");
        assertEq(usd.balanceOf(organiser), organiserUsd, "the organiser received nothing");

        HandoffVault vault = HandoffVault(payable(sale.vault()));
        (address recorded, address recordedFactory) = portal.getLaunchVault(token);
        assertEq(recorded, address(vault));
        assertEq(recordedFactory, address(vaultFactory));
        assertEq(usd.balanceOf(address(vault)), 1_600 ether, "half locked for recipients");
        assertEq(vault.roundCount(), 1);
        (uint128 share,,,) = vault.rounds(1);
        assertEq(share, 80 ether, "80 each");
        assertEq(vault.passRoot(), sale.passRoot());
        assertEq(vault.charity(), charity);

        vm.prank(_donor(0));
        sale.claimTokens();
        assertEq(IERC20(token).balanceOf(_donor(0)), 50_000 ether, "an equal tenth of the donors' half");
        vm.expectRevert(HandoffLauncher.NothingToClaim.selector);
        vm.prank(_donor(0));
        sale.claimTokens();
        vm.expectRevert(HandoffLauncher.SaleClosed.selector);
        sale.buyTicket();
    }

    function test_tradingTaxFillsALaterRound() public {
        HandoffLauncher sale = _create(_terms("tax"));
        for (uint160 i; i < TICKETS; ++i) {
            _buy(sale, _donor(i));
        }
        HandoffVault vault = HandoffVault(payable(sale.vault()));
        address token = sale.token();
        address trader = address(uint160(0xC0DE0004));

        ITestUSD(Spike1Config.TEST_USD).mint(trader, 2_000 ether);
        vm.startPrank(trader);
        usd.approve(Spike3Config.ROUTER, type(uint256).max);
        IERC20(token).approve(Spike3Config.ROUTER, type(uint256).max);
        _swap(address(usd), token, 2_000 ether, trader);
        _swap(token, address(usd), IERC20(token).balanceOf(trader) / 2, trader);
        vm.stopPrank();
        ITaxToken(token).taxProcessor().dispatch();

        uint256 id = vault.openRound();
        assertEq(id, 2);
        (uint128 share,,,) = vault.rounds(2);
        assertGe(share, 1 ether);
        assertEq(usd.balanceOf(address(vault)), vault.unallocated() + vault.reserved());
    }

    function test_refundWhenTheSaleDoesNotFill() public {
        HandoffLauncher sale = _create(_terms("short"));
        _buy(sale, _donor(0));
        _buy(sale, _donor(0));

        vm.expectRevert(HandoffLauncher.RefundUnavailable.selector);
        vm.prank(_donor(0));
        sale.refund();

        vm.warp(block.timestamp + 7 days);
        uint256 before_ = usd.balanceOf(_donor(0));
        vm.prank(_donor(0));
        sale.refund();
        assertEq(usd.balanceOf(_donor(0)) - before_, 2 * PRICE);
        assertEq(usd.balanceOf(address(sale)), 0);

        vm.expectRevert(HandoffLauncher.NothingToRefund.selector);
        vm.prank(_donor(0));
        sale.refund();
        vm.expectRevert(HandoffLauncher.SaleClosed.selector);
        sale.buyTicket();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Only what the charity signed
    // ─────────────────────────────────────────────────────────────────────────

    function test_anApprovalCannotBeForgedChangedOrBorrowed() public {
        HandoffTerms memory t = _terms("signed");
        bytes memory good = _sign(organiser, t);

        (, uint256 otherKey) = makeAddrAndKey("not-the-charity");
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(otherKey, factory.approvalDigest(organiser, t));
        _expectRefused(organiser, t, abi.encodePacked(r, s, v));

        t.passCount = 21;
        _expectRefused(organiser, t, good);
        t.passCount = 20;
        t.passRoot += 1;
        _expectRefused(organiser, t, good);
        t.passRoot -= 1;

        address copycat = address(uint160(0xBADBAD));
        vm.deal(copycat, 1 ether);
        _expectRefused(copycat, t, good);

        _createSigned(organiser, t, good);
    }

    function test_termsThatCouldNeverWorkAreRefused() public {
        HandoffTerms memory t = _terms("small");
        t.ticketCount = 9; // 1,440 in the pool: under the Portal's floor
        bytes memory signature = _sign(organiser, t);
        vm.expectRevert(abi.encodeWithSelector(HandoffLauncherFactory.SaleTooSmall.selector, 1_440 ether));
        _createSigned(organiser, t, signature);

        t = _terms("crowd");
        t.passCount = 9;
        signature = _sign(organiser, t);
        vm.expectRevert(HandoffLauncherFactory.InvalidTerms.selector);
        _createSigned(organiser, t, signature);

        t.passCount = 2_000; // less than 1 test USD each at launch
        signature = _sign(organiser, t);
        vm.expectRevert(HandoffLauncherFactory.InvalidTerms.selector);
        _createSigned(organiser, t, signature);
    }

    function test_onlyThePortalAndTheGuardianHaveSpecialCalls() public {
        vm.expectRevert();
        factory.newLauncher(organiser, "");
        vm.expectRevert();
        vaultFactory.newVault(address(1), address(2), 0, "");
        vm.expectRevert(HandoffLauncherFactory.LaunchersAreImmutable.selector);
        vm.prank(LaunchVaultAddresses.guardian());
        factory.upgradeVaultImplementation(address(this));
        vm.expectRevert();
        vaultFactory.upgradeVaultImplementation(address(this));
    }

    // ─────────────────────────────────────────────────────────────────────────

    function _terms(bytes32 seed) internal view returns (HandoffTerms memory t) {
        t.name = "Fees for Twenty";
        t.symbol = "FEES20";
        (t.salt,) = Spike1Config.mineSalt(keccak256(abi.encode(seed, address(factory))));
        t.quoteToken = Spike1Config.TEST_USD;
        t.ticketPrice = PRICE;
        t.ticketCount = TICKETS;
        t.saleDuration = 7 days;
        t.charity = charity;
        t.passRoot = 12345;
        t.passCount = 20;
    }

    function _sign(address who, HandoffTerms memory t) internal view returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(charityKey, factory.approvalDigest(who, t));
        return abi.encodePacked(r, s, v);
    }

    function _create(HandoffTerms memory t) internal returns (HandoffLauncher) {
        return _createSigned(organiser, t, _sign(organiser, t));
    }

    function _createSigned(address who, HandoffTerms memory t, bytes memory signature)
        internal
        returns (HandoffLauncher)
    {
        vm.prank(who);
        return HandoffLauncher(portal.newLauncher{value: fee}(address(factory), abi.encode(t, signature)));
    }

    function _expectRefused(address who, HandoffTerms memory t, bytes memory signature) internal {
        bytes memory data = abi.encode(t, signature);
        vm.expectRevert(HandoffLauncherFactory.NotApprovedByCharity.selector);
        vm.prank(who);
        portal.newLauncher{value: fee}(address(factory), data);
    }

    function _donor(uint160 i) internal pure returns (address) {
        return address(uint160(0xD0D00000) + i);
    }

    function _buy(HandoffLauncher sale, address donor) internal {
        ITestUSD(Spike1Config.TEST_USD).mint(donor, PRICE);
        vm.startPrank(donor);
        usd.approve(address(sale), PRICE);
        sale.buyTicket();
        vm.stopPrank();
    }

    function _swap(address from, address to, uint256 amount, address recipient) internal {
        address[] memory path = new address[](2);
        path[0] = from;
        path[1] = to;
        IRouter(Spike3Config.ROUTER)
            .swapExactTokensForTokensSupportingFeeOnTransferTokens(amount, 0, path, recipient, block.timestamp + 600);
    }
}

interface IDispatcher {
    function dispatch() external;
}

interface ITaxToken {
    function taxProcessor() external view returns (IDispatcher);
}
