// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

/// @notice The token launched in spike 1, and what is needed to trade it.
library Spike3Config {
    address internal constant TOKEN = 0xf52dcDc0F96805C9f519a0C334899D14D5fc7777;
    address internal constant VAULT = 0xbc33B2322ADd0b3d33024fCF8571eD9A008D5fB1;
    address internal constant TAX_PROCESSOR = 0x3aFE7C1453cb88Cb1Ed40fFFCA80f3db5BCB786c;
    /// @dev PancakeSwap V2 router on BNB testnet. Its factory is the launch pool's factory.
    address internal constant ROUTER = 0xc9D63ddCB9549578057EAB6A83a543DdFEE2b8c3;
}

interface IRouter {
    function swapExactTokensForTokensSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;
}

interface ITaxProcessor {
    /// @dev Permissionless: pays the accumulated quote out to the fee slots.
    function dispatch() external;
    function feeQuoteBalance() external view returns (uint256);
    function marketQuoteBalance() external view returns (uint256);
}
