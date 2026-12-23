// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";

import {SplitVault} from "src/vault/SplitVault.sol";
import {Spike1Config, ITestUSD} from "./Spike1Config.sol";
import {Spike3Config, IRouter, ITaxProcessor} from "./Spike3Config.sol";

/// @notice Spike 3: trade the launched token until its tax reaches the vault.
///         Run one step at a time, so each step is estimated against the chain as the last one left it:
///         `--sig "buy()"`, `--sig "sell(uint256)" 5000`, `--sig "sell(uint256)" 10000`, `--sig "dispatch()"`, `--sig "claim()"`.
contract Spike3Trade is Script {
    uint256 internal constant BUY_USD = 400 ether;

    function buy() external {
        (uint256 key, address me) = _wallet();
        vm.startBroadcast(key);
        uint256 held = IERC20(Spike1Config.TEST_USD).balanceOf(me);
        if (held < BUY_USD) ITestUSD(Spike1Config.TEST_USD).mint(me, BUY_USD - held);
        IERC20(Spike1Config.TEST_USD).approve(Spike3Config.ROUTER, BUY_USD);
        _swap(Spike1Config.TEST_USD, Spike3Config.TOKEN, BUY_USD, me);
        vm.stopBroadcast();
        _report();
    }

    /// @param bps Share of the wallet's tokens to sell.
    function sell(uint256 bps) external {
        (uint256 key, address me) = _wallet();
        uint256 amount = IERC20(Spike3Config.TOKEN).balanceOf(me) * bps / 10_000;
        vm.startBroadcast(key);
        IERC20(Spike3Config.TOKEN).approve(Spike3Config.ROUTER, amount);
        _swap(Spike3Config.TOKEN, Spike1Config.TEST_USD, amount, me);
        vm.stopBroadcast();
        _report();
    }

    /// @notice Pays the converted tax into the vault. Anyone may call this.
    function dispatch() external {
        (uint256 key,) = _wallet();
        vm.startBroadcast(key);
        ITaxProcessor(Spike3Config.TAX_PROCESSOR).dispatch();
        vm.stopBroadcast();
        _report();
    }

    /// @notice Withdraws this wallet's share of the vault, to show the money is really there.
    function claim() external {
        (uint256 key,) = _wallet();
        vm.startBroadcast(key);
        SplitVault(payable(Spike3Config.VAULT)).claim();
        vm.stopBroadcast();
        _report();
    }

    function _wallet() internal view returns (uint256 key, address me) {
        require(block.chainid == Spike1Config.CHAIN_ID, "not BNB testnet (97)");
        key = vm.envUint("PRIVATE_KEY");
        me = vm.addr(key);
    }

    function _swap(address from, address to, uint256 amount, address recipient) internal {
        address[] memory path = new address[](2);
        path[0] = from;
        path[1] = to;
        // No price floor: a testnet pool with one trader.
        IRouter(Spike3Config.ROUTER)
            .swapExactTokensForTokensSupportingFeeOnTransferTokens(
                amount, 0, path, recipient, block.timestamp + 1 hours
            );
    }

    function _report() internal view {
        ITaxProcessor proc = ITaxProcessor(Spike3Config.TAX_PROCESSOR);
        console2.log("tax still held as tokens", IERC20(Spike3Config.TOKEN).balanceOf(Spike3Config.TOKEN) / 1 ether);
        console2.log("waiting in processor, Flap (wei)", proc.feeQuoteBalance());
        console2.log("waiting in processor, vault (wei)", proc.marketQuoteBalance());
        console2.log("test USD in vault (wei)", IERC20(Spike1Config.TEST_USD).balanceOf(Spike3Config.VAULT));
    }
}
