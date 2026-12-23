// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ClonesUpgradeable} from "@openzeppelin-contracts-upgradeable/proxy/ClonesUpgradeable.sol";

import {IPortalTypes} from "src/flap/IPortal.sol";
import {SplitVault} from "src/vault/SplitVault.sol";

/// @notice Live Portal reads that are not in the Portal subset Flap ships with its examples.
interface IPortalSettings {
    function version() external view returns (string memory);
    function SALT_LOCK_FEE() external view returns (uint256);
    function featureFlags() external view returns (uint256);
    function launchQuoteConfig(uint8 kind, address quoteToken)
        external
        view
        returns (bool enabled, uint256 quotePriceUsd);
}

/// @notice Flap's test USD. `mint` is open to anyone on testnet.
interface ITestUSD {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address who) external view returns (uint256);
}

/// @notice The one launch shape of spike 1, shared by the broadcast script and the fork rehearsal so that what is
///         rehearsed is exactly what gets sent.
library Spike1Config {
    uint256 internal constant CHAIN_ID = 97;
    address internal constant PORTAL = 0x000042108465206185A077Edc3F3fd2b49060000;
    address internal constant TEST_USD = 0x190C989D5665a0e404B444b53CAE9AbCfb600157;
    /// @dev Implementation the Portal clones for tax tokens (from Flap's fork tests).
    address internal constant TOKEN_IMPL = 0x7777c57ff7dc441c1715b2e36fa581c48B782222;
    address internal constant WBNB = 0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd;

    uint256 internal constant TOTAL_SUPPLY = 1_000_000 ether;
    /// @dev The PRD's pool number. Test USD has 18 decimals.
    uint256 internal constant POOL_QUOTE = 1_600 ether;
    uint16 internal constant TAX_BPS = 300;
    uint16 internal constant VAULT_BPS = 8_000;
    uint16 internal constant BURN_BPS = 2_000;

    /// @dev The Portal requires every launch address to end in 0x7777.
    function mineSalt(bytes32 seed) internal pure returns (bytes32 salt, address token) {
        for (uint256 i;; ++i) {
            assembly ("memory-safe") {
                mstore(0x00, seed)
                mstore(0x20, i)
                salt := keccak256(0x00, 0x40)
            }
            token = ClonesUpgradeable.predictDeterministicAddress(TOKEN_IMPL, salt, PORTAL);
            if (uint16(uint160(token)) == 0x7777) return (salt, token);
        }
    }

    /// @notice 3% buy and sell tax: 80% to the vault, 20% burned. The whole supply seeds the pool.
    /// @dev The vault is Flap's example SplitVault paying 100% to `vaultRecipient`. It stands in for HandoffVault.
    function params(address vaultFactory, address vaultRecipient, bytes32 salt)
        internal
        pure
        returns (IPortalTypes.CreateTaxTokenParams memory p)
    {
        SplitVault.Recipient[] memory recipients = new SplitVault.Recipient[](1);
        recipients[0] = SplitVault.Recipient({recipient: vaultRecipient, bps: 10_000});

        IPortalTypes.FeeConfig[] memory fees = new IPortalTypes.FeeConfig[](2);
        fees[0] = IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.DEFLATION, bps: BURN_BPS, configData: ""});
        fees[1] = IPortalTypes.FeeConfig({
            feeType: IPortalTypes.FeeSlotType.VAULT,
            bps: VAULT_BPS,
            configData: abi.encode(
                IPortalTypes.FeeConfigVault({vaultFactory: vaultFactory, vaultData: abi.encode(recipients)})
            )
        });

        p.name = "Handoff Spike 1";
        p.symbol = "HSPIKE";
        p.totalSupply = TOTAL_SUPPLY;
        p.salt = salt;
        p.quoteToken = TEST_USD;
        p.poolQuote = POOL_QUOTE;
        p.poolToken = TOTAL_SUPPLY;
        p.buyTaxRate = TAX_BPS;
        p.sellTaxRate = TAX_BPS;
        p.taxDuration = 365 days;
        p.antiFarmerDuration = 1 days;
        p.feeConfigs = fees;
    }
}
