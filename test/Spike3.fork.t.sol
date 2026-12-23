// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";

import {SplitVault} from "src/vault/SplitVault.sol";
import {Spike1Config, ITestUSD} from "../script/Spike1Config.sol";
import {Spike3Config, IRouter, ITaxProcessor} from "../script/Spike3Config.sol";

/// @notice Trades the live `HSPIKE` token on a fork of testnet and follows its tax into the vault.
contract Spike3ForkTest is Test {
    address internal trader = address(uint160(0xC0DE0004));
    /// @dev The vault's only recipient: the spike 1 deployer.
    address internal beneficiary = 0xB23Fe4Cd732D716f6c81D44047B60aB9EE56491e;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        ITestUSD(Spike1Config.TEST_USD).mint(trader, 400 ether);
    }

    function test_spike3_taxReachesTheVault() public {
        ITaxProcessor proc = ITaxProcessor(Spike3Config.TAX_PROCESSOR);
        IERC20 usd = IERC20(Spike1Config.TEST_USD);
        IERC20 token = IERC20(Spike3Config.TOKEN);

        vm.startPrank(trader);
        usd.approve(Spike3Config.ROUTER, type(uint256).max);
        token.approve(Spike3Config.ROUTER, type(uint256).max);
        _swap(address(usd), address(token), 400 ether);
        // A sale converts the tax already collected (the buy's) into test USD.
        _swap(address(token), address(usd), token.balanceOf(trader) / 2);
        vm.stopPrank();

        uint256 toFlap = proc.feeQuoteBalance();
        uint256 toVault = proc.marketQuoteBalance();
        assertGt(toVault, 0, "tax was converted");
        // Flap takes 10% of the tax first. Of the rest, 20% is burned and 80% goes to the vault: 10 to 72.
        assertApproxEqRel(toVault * 10, toFlap * 72, 0.001e18, "Flap's cut");

        uint256 vaultBefore = usd.balanceOf(Spike3Config.VAULT);
        proc.dispatch();
        assertEq(usd.balanceOf(Spike3Config.VAULT) - vaultBefore, toVault, "vault received its share");

        uint256 owed = SplitVault(payable(Spike3Config.VAULT)).claimable(beneficiary);
        assertGe(owed, toVault, "vault recognised the money");
        uint256 before_ = usd.balanceOf(beneficiary);
        vm.prank(beneficiary);
        SplitVault(payable(Spike3Config.VAULT)).claim();
        assertEq(usd.balanceOf(beneficiary) - before_, owed, "and it can be withdrawn");
        console2.log("to vault (wei)", toVault);
        console2.log("to Flap (wei)", toFlap);
    }

    function _swap(address from, address to, uint256 amount) internal {
        address[] memory path = new address[](2);
        path[0] = from;
        path[1] = to;
        IRouter(Spike3Config.ROUTER)
            .swapExactTokensForTokensSupportingFeeOnTransferTokens(amount, 0, path, trader, block.timestamp + 600);
    }
}
