// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Initializable} from "@openzeppelin-contracts-upgradeable/proxy/utils/Initializable.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/token/ERC20/utils/SafeERC20.sol";
import {Strings} from "@openzeppelin/utils/Strings.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";

import {DirectLaunchVaultBase} from "src/flap/DirectLaunchVaultBase.sol";
import {VaultUISchema, VaultMethodSchema, FieldDescriptor} from "src/flap/IVaultSchemas.sol";

interface IHandoffSale {
    function passRoot() external view returns (uint256);
    function passCount() external view returns (uint32);
    function charity() external view returns (address);
    function quoteToken() external view returns (address);
}

/// @title HandoffVault
/// @notice Holds the recipients' money. It arrives at launch and later from trading tax, is split into rounds, and
///         each approved pass can take one equal share per round to any wallet, without showing which pass it is.
///         There is no owner and no withdrawal: the only way out is a valid proof from an approved pass.
/// @dev The pass list is copied from the Launcher once and no function changes it. Flap's Guardian can upgrade the
///      vault logic through the factory's beacon; nobody else can.
contract HandoffVault is DirectLaunchVaultBase, Initializable {
    using SafeERC20 for IERC20;
    using Strings for uint256;

    /// @notice An unclaimed share goes back into the pot after this long. It never goes to the organiser.
    uint256 public constant CLAIM_WINDOW = 90 days;
    /// @notice A round must pay at least this per pass, so revenue cannot be chopped into dust rounds.
    uint256 public constant MIN_SHARE = 1 ether;

    struct Round {
        uint128 share;
        uint64 openedAt;
        uint32 claims;
        bool closed;
    }

    ISemaphoreVerifier public immutable verifier;

    address public taxToken;
    IERC20 public quoteToken;
    address public launcher;
    address public charity;
    uint256 public passRoot;
    uint32 public passCount;

    /// @notice Money received and not yet put into a round.
    uint256 public unallocated;
    /// @notice Money held for open rounds.
    uint256 public reserved;
    uint256 public totalReceived;
    uint256 public totalPaid;
    uint32 public totalClaims;

    /// @dev Round ids start at 1.
    mapping(uint256 id => Round) public rounds;
    uint256 public roundCount;
    mapping(uint256 nullifier => bool) public nullifierUsed;

    event RevenueRecognized(uint256 amount, uint256 totalReceived);
    event RoundOpened(uint256 indexed round, uint256 share);
    event Claimed(uint256 indexed round, uint256 indexed nullifier, address indexed recipient, uint256 amount);
    event RoundClosed(uint256 indexed round, uint256 returned);

    error ZeroAddress();
    error NothingToOpen();
    error NoSuchRound();
    error ClaimWindowClosed();
    error ClaimWindowOpen();
    error RoundFullyClaimed();
    error AlreadyClaimed();
    error InvalidProof();
    error NoNativeValue();

    constructor(ISemaphoreVerifier verifier_) {
        verifier = verifier_;
        _disableInitializers();
    }

    function initialize(address taxToken_, address launcher_) external initializer {
        if (taxToken_ == address(0) || launcher_ == address(0)) revert ZeroAddress();
        IHandoffSale sale = IHandoffSale(launcher_);
        taxToken = taxToken_;
        launcher = launcher_;
        charity = sale.charity();
        quoteToken = IERC20(sale.quoteToken());
        passRoot = sale.passRoot();
        passCount = sale.passCount();
    }

    function version() external pure returns (string memory) {
        return "v1.0.0";
    }

    /// @dev Flap's zero-value ping after a tax transfer. The money is counted by balance change.
    receive() external payable {
        if (msg.value != 0) revert NoNativeValue();
        sync();
    }

    /// @notice Count any money that has arrived since the last look.
    function sync() public {
        uint256 held = quoteToken.balanceOf(address(this));
        uint256 known = unallocated + reserved;
        if (held <= known) return;
        uint256 amount = held - known;
        unallocated += amount;
        totalReceived += amount;
        emit RevenueRecognized(amount, totalReceived);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Rounds
    // ─────────────────────────────────────────────────────────────────────────

    /// @notice Freeze the money waiting in the pot into a new round, split equally between the passes.
    ///         Anyone can call it.
    function openRound() external returns (uint256 id) {
        sync();
        uint256 share = unallocated / passCount;
        if (share < MIN_SHARE) revert NothingToOpen();
        uint256 amount = share * passCount;
        unallocated -= amount;
        reserved += amount;
        id = ++roundCount;
        rounds[id] = Round({share: uint128(share), openedAt: uint64(block.timestamp), claims: 0, closed: false});
        emit RoundOpened(id, share);
    }

    /// @notice After the claim window, return what nobody claimed to the pot for the next round. Anyone can call it.
    function closeRound(uint256 id) external {
        Round storage r = rounds[id];
        if (r.openedAt == 0 || r.closed) revert NoSuchRound();
        if (block.timestamp < r.openedAt + CLAIM_WINDOW) revert ClaimWindowOpen();
        r.closed = true;
        uint256 returned = uint256(r.share) * (passCount - r.claims);
        reserved -= returned;
        unallocated += returned;
        emit RoundClosed(id, returned);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Claims
    // ─────────────────────────────────────────────────────────────────────────

    /// @notice What a proof must carry. It binds the proof to this chain, vault, round and wallet, so whoever
    ///         submits it cannot redirect the money.
    function messageFor(uint256 round, address recipient) public view returns (uint256) {
        return uint256(keccak256(abi.encode(block.chainid, address(this), round, recipient)));
    }

    /// @notice A pass has exactly one nullifier per scope, so it claims once per round.
    function scopeFor(uint256 round) public view returns (uint256) {
        return uint256(keccak256(abi.encode(block.chainid, address(this), round)));
    }

    /// @notice Take one share of `round` to `recipient`. Anyone may submit it, so the recipient needs no gas.
    /// @param depth     Depth of the pass tree the proof was made for.
    /// @param nullifier The pass's one-time tag for this round. It does not reveal the pass.
    /// @param points    The Groth16 proof, packed as Semaphore packs it.
    function claim(uint256 round, uint256 depth, uint256 nullifier, uint256[8] calldata points, address recipient)
        external
    {
        if (recipient == address(0)) revert ZeroAddress();
        Round storage r = rounds[round];
        if (r.openedAt == 0) revert NoSuchRound();
        if (r.closed || block.timestamp >= r.openedAt + CLAIM_WINDOW) revert ClaimWindowClosed();
        if (nullifierUsed[nullifier]) revert AlreadyClaimed();
        // A pass list with more leaves than the approved count must not eat into other rounds.
        if (r.claims >= passCount) revert RoundFullyClaimed();

        // The verifier rejects any public signal outside the scalar field, so a nullifier cannot be re-encoded.
        bool ok = verifier.verifyProof(
            [points[0], points[1]],
            [[points[2], points[3]], [points[4], points[5]]],
            [points[6], points[7]],
            [passRoot, nullifier, _hash(messageFor(round, recipient)), _hash(scopeFor(round))],
            depth
        );
        if (!ok) revert InvalidProof();

        uint256 amount = r.share;
        nullifierUsed[nullifier] = true;
        r.claims += 1;
        totalClaims += 1;
        reserved -= amount;
        totalPaid += amount;
        emit Claimed(round, nullifier, recipient, amount);
        quoteToken.safeTransfer(recipient, amount);
    }

    /// @dev Semaphore's hash into the scalar field.
    function _hash(uint256 value) private pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(value))) >> 8;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // IDirectLaunchVault
    // ─────────────────────────────────────────────────────────────────────────

    function description() public view override returns (string memory) {
        return string.concat(
            "HandoffVault: all revenue goes in equal shares to ",
            uint256(passCount).toString(),
            " anonymous passes approved by charity ",
            Strings.toHexString(charity),
            ". No fee, and nothing to the organiser. Received ",
            totalReceived.toString(),
            ", paid ",
            totalPaid.toString(),
            " (smallest units) in ",
            uint256(totalClaims).toString(),
            " claims over ",
            roundCount.toString(),
            " rounds. Unclaimed shares return to the pot after 90 days. Upgradeable by Flap's Guardian only."
        );
    }

    function vaultUISchema() public pure override returns (VaultUISchema memory schema) {
        schema.vaultType = "HandoffVault";
        schema.description =
        "Money for anonymous recipients, in equal shares per round. Claims need a proof made in the Handoff app.";
        schema.methods = new VaultMethodSchema[](5);

        schema.methods[0].name = "totalReceived";
        schema.methods[0].description = "All money that has reached the vault.";
        schema.methods[0].outputs = new FieldDescriptor[](1);
        schema.methods[0].outputs[0] = FieldDescriptor("amount", "uint256", "Received", 18);

        schema.methods[1].name = "totalPaid";
        schema.methods[1].description = "All money claimed by recipients.";
        schema.methods[1].outputs = new FieldDescriptor[](1);
        schema.methods[1].outputs[0] = FieldDescriptor("amount", "uint256", "Paid", 18);

        schema.methods[2].name = "roundCount";
        schema.methods[2].description = "Rounds opened so far.";
        schema.methods[2].outputs = new FieldDescriptor[](1);
        schema.methods[2].outputs[0] = FieldDescriptor("count", "uint256", "Rounds", 0);

        schema.methods[3].name = "openRound";
        schema.methods[3].description = "Split the waiting money into a new round.";
        schema.methods[3].isWriteMethod = true;

        schema.methods[4].name = "closeRound";
        schema.methods[4].description = "After 90 days, return unclaimed shares to the pot.";
        schema.methods[4].inputs = new FieldDescriptor[](1);
        schema.methods[4].inputs[0] = FieldDescriptor("id", "uint256", "Round number", 0);
        schema.methods[4].isWriteMethod = true;
    }
}
