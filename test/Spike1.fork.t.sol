// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";

import {IPortal, IPortalTypes} from "src/flap/IPortal.sol";
import {IStrategy} from "src/flap/IStrategy.sol";
import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {SplitVaultFactory} from "src/vault/SplitVaultFactory.sol";
import {Spike1Config, IPortalSettings, ITestUSD} from "../script/Spike1Config.sol";

/// @dev Test double: takes the reserved half so the PRD's 50% pool share can be checked against the live floor.
contract ReserveSink {
    function initializeDistribution(address token, uint256 amount, bytes calldata, bytes32) external {
        require(IERC20(token).transferFrom(msg.sender, address(this), amount), "pull failed");
    }
}

/// @notice Rehearses spike 1 against a fork of the live BNB testnet Portal. Nothing on the Portal is mocked or
///         opened by an admin: the gate and quote settings are whatever testnet has right now.
contract Spike1ForkTest is Test {
    IPortal internal portal = IPortal(Spike1Config.PORTAL);
    address internal deployer = address(uint160(0xC0DE0001));
    SplitVaultFactory internal factory;
    /// @dev Mined once: mining inside every probe would exhaust the test's gas.
    bytes32 internal probeSalt;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        assertEq(block.chainid, Spike1Config.CHAIN_ID);
        factory = new SplitVaultFactory(Spike1Config.WBNB);
        ITestUSD(Spike1Config.TEST_USD).mint(deployer, 100_000 ether);
        vm.prank(deployer);
        ITestUSD(Spike1Config.TEST_USD).approve(Spike1Config.PORTAL, type(uint256).max);
        (probeSalt,) = Spike1Config.mineSalt("floor");
    }

    function test_spike1_launch() public {
        (bytes32 salt, address predicted) = Spike1Config.mineSalt("rehearsal");
        IPortalTypes.CreateTaxTokenParams memory p = Spike1Config.params(address(factory), deployer, salt);
        Distribution memory none;
        IPortalTypes.CreatorBuyParams memory noBuy;

        vm.prank(deployer);
        uint256 gasBefore = gasleft();
        (address token, address pool) = portal.launchTaxTokenV2(p, none, noBuy);
        console2.log("launch gas", gasBefore - gasleft());

        assertEq(token, predicted);
        assertEq(IERC20(Spike1Config.TEST_USD).balanceOf(pool), Spike1Config.POOL_QUOTE, "test USD in the pool");
        assertEq(IERC20(token).balanceOf(pool), Spike1Config.TOTAL_SUPPLY, "whole supply in the pool");
        (address vault, address vaultFactory) = portal.getLaunchVault(token);
        assertEq(vaultFactory, address(factory));
        assertGt(vault.code.length, 0);
    }

    /// @notice Measures the minimum pool quote the live Portal accepts, at a 100% and at a 50% pool share.
    function test_spike1_liveLiquidityFloor() public {
        (, uint256 usdPrice) = IPortalSettings(Spike1Config.PORTAL).launchQuoteConfig(0, Spike1Config.TEST_USD);
        console2.log("test USD price (1e18 = $1)", usdPrice);
        console2.log("min pool quote, 100% share (USD)", _minPoolQuote(10_000) / 1 ether);
        console2.log("min pool quote,  50% share (USD)", _minPoolQuote(5_000) / 1 ether);
        assertTrue(_launches(1_600 ether, 5_000), "PRD: 1,600 at a 50% share must launch");
    }

    function _minPoolQuote(uint256 poolBps) internal returns (uint256) {
        uint256 lo = 0;
        uint256 hi = 20_000;
        assertTrue(_launches(hi * 1 ether, poolBps), "upper bound must launch");
        while (hi - lo > 1) {
            uint256 mid = (lo + hi) / 2;
            if (mid > 0 && _launches(mid * 1 ether, poolBps)) hi = mid;
            else lo = mid;
        }
        return hi * 1 ether;
    }

    /// @dev Tries a launch and rolls the fork back, so each probe starts from the same state.
    function _launches(uint256 poolQuote, uint256 poolBps) internal returns (bool ok) {
        uint256 snap = vm.snapshot();
        IPortalTypes.CreateTaxTokenParams memory p = Spike1Config.params(address(factory), deployer, probeSalt);
        p.poolQuote = poolQuote;
        p.poolToken = p.totalSupply * poolBps / 10_000;
        Distribution memory d;
        if (poolBps < 10_000) {
            d.target = DistributionTarget.EXPLICIT;
            d.strategy = address(new ReserveSink());
            d.amount = uint128(p.totalSupply - p.poolToken);
        }
        IPortalTypes.CreatorBuyParams memory noBuy;
        vm.prank(deployer);
        try portal.launchTaxTokenV2(p, d, noBuy) {
            ok = true;
        } catch {}
        vm.revertTo(snap);
    }
}
