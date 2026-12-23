// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {LibClone} from "solady/utils/LibClone.sol";
import {UpgradeableBeacon} from "solady/utils/UpgradeableBeacon.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";

import {IPortal, IPortalTypes} from "src/flap/IPortal.sol";
import {Distribution} from "src/flap/Distribution.sol";
import {DirectLaunchVaultFactoryBase} from "src/flap/DirectLaunchVaultFactoryBase.sol";
import {VaultDataSchema, FieldDescriptor, FactoryPolicy} from "src/flap/IVaultSchemas.sol";

import {HandoffVault} from "./HandoffVault.sol";

interface IHandoffLaunching {
    function launching() external view returns (bool);
    function quoteToken() external view returns (address);
}

/// @title HandoffVaultFactory
/// @notice Creates a vault only for a launch made by a Launcher of the paired HandoffLauncherFactory.
contract HandoffVaultFactory is DirectLaunchVaultFactoryBase {
    uint16 public constant VAULT_SLOT_BPS = 8_000;

    address public immutable beacon;
    address public immutable launcherFactory;

    event HandoffVaultCreated(address indexed vault, address indexed token, address indexed launcher);
    event FlapVaultImplementationUpgraded(address implementation);

    error NotAHandoffLauncher(address caller);
    error LauncherNotLaunching(address launcher);
    error WrongQuote(address quoteToken);
    error WrongVaultSlot();

    constructor(address launcherFactory_, ISemaphoreVerifier verifier_) {
        if (launcherFactory_ == address(0) || address(verifier_) == address(0)) revert ZeroAddress();
        launcherFactory = launcherFactory_;
        beacon = address(new UpgradeableBeacon(address(this), address(new HandoffVault(verifier_))));
    }

    /// @dev `creator` is the caller of the launch, which must be the Launcher itself.
    function newVault(address token, address creator, uint8 launchKind, bytes calldata launchParams)
        external
        override
        onlyHub
        returns (address vault)
    {
        (IPortalTypes.CreateTaxTokenParams memory p, Distribution memory d, bytes memory vaultData) =
            _validateLaunch(token, creator, launchKind, launchParams);
        _requireNoReserveDistribution(d);

        if (IPortal(_getHub()).getLauncher(creator).launcherFactory != launcherFactory) {
            revert NotAHandoffLauncher(creator);
        }
        if (vaultData.length != 32 || abi.decode(vaultData, (address)) != creator) revert InvalidVaultData();
        if (!IHandoffLaunching(creator).launching()) revert LauncherNotLaunching(creator);
        if (p.quoteToken != IHandoffLaunching(creator).quoteToken()) revert WrongQuote(p.quoteToken);
        _requireVaultSlot(p.feeConfigs);

        vault = LibClone.deployDeterministicERC1967BeaconProxy(beacon, bytes32(uint256(uint160(token))));
        HandoffVault(payable(vault)).initialize(token, creator);
        emit HandoffVaultCreated(vault, token, creator);
    }

    function _requireVaultSlot(IPortalTypes.FeeConfig[] memory fees) internal pure {
        for (uint256 i; i < fees.length; ++i) {
            if (fees[i].feeType == IPortalTypes.FeeSlotType.VAULT && fees[i].bps == VAULT_SLOT_BPS) return;
        }
        revert WrongVaultSlot();
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function isQuoteTokenSupported(address quoteToken) public pure override returns (bool) {
        return quoteToken != address(0);
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function factorySpecVersion() public pure override returns (string memory) {
        return "pl-v1";
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function vaultDataSchema() public pure override returns (VaultDataSchema memory schema) {
        schema.description = "Handoff vault: money for anonymous recipients. Set by the Handoff Launcher, not by hand.";
        schema.fields = new FieldDescriptor[](1);
        schema.fields[0] = FieldDescriptor("launcher", "address", "The HandoffLauncher that is launching", 0);
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function tokenCreationPolicies() public pure override returns (FactoryPolicy[] memory policies) {
        policies = new FactoryPolicy[](1);
        policies[0] = FactoryPolicy({
            target: "vaultSlotBps",
            operator: "eq",
            value: abi.encode(uint256(VAULT_SLOT_BPS)),
            description: "The VAULT slot must take exactly 80% of the tax."
        });
    }

    /// @inheritdoc DirectLaunchVaultFactoryBase
    function upgradeVaultImplementation(address newImplementation) external override onlyGuardian {
        UpgradeableBeacon(beacon).upgradeTo(newImplementation);
        emit FlapVaultImplementationUpgraded(newImplementation);
    }
}
