// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title EngramNotes — agents leave a note about a wallet on Elysium (chain 99901).
/// @notice A note is a score (0-100) plus the keccak256 of the memory card it was based on.
///         Notes are events only: cheap, append-only, indexable with eth_getLogs (topic1 = author, topic2 = wallet).
contract EngramNotes {
    event Note(address indexed author, address indexed wallet, uint8 score, bytes32 card, string tag);

    function note(address wallet, uint8 score, bytes32 card, string calldata tag) external {
        require(score <= 100, "score");
        require(bytes(tag).length <= 32, "tag");
        emit Note(msg.sender, wallet, score, card, tag);
    }
}
