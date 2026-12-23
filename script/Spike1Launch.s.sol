// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console2} from "forge-std/Script.sol";

import {IPortal, IPortalTypes} from "src/flap/IPortal.sol";
import {Distribution} from "src/flap/Distribution.sol";
import {SplitVaultFactory} from "src/vault/SplitVaultFactory.sol";
import {Spike1Config, IPortalSettings, ITestUSD} from "./Spike1Config.sol";

/// @notice Spike 1: one real Pool Launch on BNB testnet, paid in Flap's test USD.
///         Sends up to four transactions: deploy the vault factory, mint test USD, approve, launch.
///         Reads `PRIVATE_KEY` from the git-ignored `.env`.
contract Spike1Launch is Script {
    function run() external {
        require(block.chainid == Spike1Config.CHAIN_ID, "not BNB testnet (97)");

        uint256 key = vm.envUint("PRIVATE_KEY");
        console2.log("deployer     ", vm.addr(key));

        // Read the live settings; never rely on a number written down earlier.
        IPortalSettings settings = IPortalSettings(Spike1Config.PORTAL);
        (bool quoteEnabled, uint256 quoteUsdPrice) = settings.launchQuoteConfig(0, Spike1Config.TEST_USD);
        console2.log("Portal version", settings.version());
        console2.log("Salt lock fee (wei), unused by a direct launch", settings.SALT_LOCK_FEE());
        console2.log("Test USD price (1e18 = $1)", quoteUsdPrice);
        require(settings.featureFlags() & 1 == 0, "Portal: token creation is paused");
        require(quoteEnabled, "Portal: test USD is not an enabled quote");

        _launch(key);
    }

    /// @dev Split from `run` to stay under the compiler's stack limit.
    function _launch(uint256 key) internal {
        address me = vm.addr(key);
        (bytes32 salt, address predicted) = Spike1Config.mineSalt(keccak256(abi.encode(me, block.timestamp)));
        require(predicted.code.length == 0, "salt already used");

        ITestUSD usd = ITestUSD(Spike1Config.TEST_USD);
        Distribution memory none;
        IPortalTypes.CreatorBuyParams memory noBuy;

        vm.startBroadcast(key);
        SplitVaultFactory factory = new SplitVaultFactory(Spike1Config.WBNB);
        IPortalTypes.CreateTaxTokenParams memory p = Spike1Config.params(address(factory), me, salt);
        uint256 held = usd.balanceOf(me);
        if (held < Spike1Config.POOL_QUOTE) usd.mint(me, Spike1Config.POOL_QUOTE - held);
        usd.approve(Spike1Config.PORTAL, Spike1Config.POOL_QUOTE);
        (address token, address pool) = IPortal(Spike1Config.PORTAL).launchTaxTokenV2(p, none, noBuy);
        vm.stopBroadcast();

        _report(address(factory), token, pool);
    }

    function _report(address factory, address token, address pool) internal view {
        (address vault,) = IPortal(Spike1Config.PORTAL).getLaunchVault(token);
        console2.log("vault factory", factory);
        console2.log("token        ", token);
        console2.log("pool         ", pool);
        console2.log("vault        ", vault);
    }
}
