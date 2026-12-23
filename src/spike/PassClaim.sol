// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/token/ERC20/utils/SafeERC20.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";

/// @title PassClaim
/// @notice Spike 2: one private claim round. A holder of one of the approved passes takes one equal share to any
///         wallet, without showing which pass they hold. Anyone can submit the transaction, so the receiving
///         wallet needs no gas. This is the claim rule HandoffVault will use; it is not the vault.
/// @dev The pass list is frozen: `root` is fixed at deployment and never taken from the caller. Used nullifiers
///      are kept here, not in a shared Semaphore contract that someone else could call first.
contract PassClaim {
    using SafeERC20 for IERC20;

    uint256 public constant ROUND = 1;

    ISemaphoreVerifier public immutable verifier;
    IERC20 public immutable token;
    /// @notice Merkle root of the approved pass commitments.
    uint256 public immutable root;
    uint256 public immutable passCount;
    /// @notice What every claim pays. Equal amounts only: different amounts would identify people.
    uint256 public immutable share;

    mapping(uint256 => bool) public nullifierUsed;
    uint256 public claimCount;

    event Claimed(uint256 indexed round, uint256 indexed nullifier, address indexed recipient, uint256 amount);

    error ZeroRecipient();
    error AlreadyClaimed();
    error InvalidProof();

    constructor(ISemaphoreVerifier verifier_, IERC20 token_, uint256 root_, uint256 passCount_, uint256 share_) {
        verifier = verifier_;
        token = token_;
        root = root_;
        passCount = passCount_;
        share = share_;
    }

    /// @notice The message a proof must carry. It binds the proof to this chain, contract, round and wallet, so
    ///         whoever submits it cannot redirect the money.
    function messageFor(address recipient) public view returns (uint256) {
        return uint256(keccak256(abi.encode(block.chainid, address(this), ROUND, recipient)));
    }

    /// @notice The scope a proof must use. A pass has exactly one nullifier per scope, so it claims once per round
    ///         whatever wallet it names.
    function scope() public view returns (uint256) {
        return uint256(keccak256(abi.encode(block.chainid, address(this), ROUND)));
    }

    /// @param depth     Depth of the pass tree the proof was made for.
    /// @param nullifier The pass's one-time tag for this round. It does not reveal the pass.
    /// @param points    The Groth16 proof, packed as Semaphore packs it.
    function claim(uint256 depth, uint256 nullifier, uint256[8] calldata points, address recipient) external {
        if (recipient == address(0)) revert ZeroRecipient();
        if (nullifierUsed[nullifier]) revert AlreadyClaimed();

        // The verifier rejects any public signal outside the scalar field, so a nullifier cannot be re-encoded.
        bool ok = verifier.verifyProof(
            [points[0], points[1]],
            [[points[2], points[3]], [points[4], points[5]]],
            [points[6], points[7]],
            [root, nullifier, _hash(messageFor(recipient)), _hash(scope())],
            depth
        );
        if (!ok) revert InvalidProof();

        nullifierUsed[nullifier] = true;
        ++claimCount;
        emit Claimed(ROUND, nullifier, recipient, share);
        token.safeTransfer(recipient, share);
    }

    /// @dev Semaphore's hash into the scalar field.
    function _hash(uint256 value) private pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(value))) >> 8;
    }
}
