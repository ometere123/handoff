// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice Everything the charity approves for one cause coin. The charity signs all of it, together with the
///         organiser's address, so nobody else can use the approval or change a word of it.
struct HandoffTerms {
    string name;
    string symbol;
    string meta;
    /// @dev Launch salt, mined so the token address ends in `0x7777`. Also makes each approval usable once.
    bytes32 salt;
    address quoteToken;
    uint256 ticketPrice;
    uint32 ticketCount;
    /// @dev Seconds, counted from the Launcher's creation.
    uint32 saleDuration;
    address charity;
    /// @dev Merkle root of the recipients' pass commitments.
    uint256 passRoot;
    uint32 passCount;
}
