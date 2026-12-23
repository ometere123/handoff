// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {EIP712} from "@openzeppelin/utils/cryptography/EIP712.sol";
import {SignatureChecker} from "@openzeppelin/utils/cryptography/SignatureChecker.sol";
import {LibClone} from "solady/utils/LibClone.sol";

import {LauncherFactoryBase} from "src/flap/LauncherFactoryBase.sol";
import {LauncherDataSchema, FieldDescriptor} from "src/flap/IVaultSchemas.sol";

import {HandoffTerms} from "./HandoffTerms.sol";
import {HandoffLauncher} from "./HandoffLauncher.sol";

interface IQuoteConfig {
    function launchQuoteConfig(uint8 kind, address quoteToken)
        external
        view
        returns (bool enabled, uint256 quotePriceUsd);
}

/// @title HandoffLauncherFactory
/// @notice Creates a Launcher only for terms the named charity has signed.
/// @dev Launchers are immutable clones: nobody, the Guardian included, can change one that holds donations.
contract HandoffLauncherFactory is LauncherFactoryBase, EIP712 {
    bytes32 public constant APPROVAL_TYPEHASH = keccak256(
        "Approval(address organiser,string name,string symbol,string meta,bytes32 salt,address quoteToken,uint256 ticketPrice,uint32 ticketCount,uint32 saleDuration,address charity,uint256 passRoot,uint32 passCount)"
    );
    /// @dev Fewer passes than this is too small a crowd to hide in.
    uint32 public constant MIN_PASSES = 10;
    uint32 public constant MAX_PASSES = 10_000;
    uint32 public constant MAX_TICKETS = 10_000;
    uint32 public constant MIN_SALE = 1 hours;
    uint32 public constant MAX_SALE = 30 days;
    /// @dev The Portal's floor for a 50% pool share, measured on testnet. A smaller sale could never launch.
    uint256 public constant MIN_POOL_USD = 1_500e18;
    /// @dev Must match HandoffVault.MIN_SHARE.
    uint256 internal constant MIN_SHARE = 1 ether;
    /// @dev Order of the SNARK scalar field: a pass root is an element of it.
    uint256 internal constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

    address public immutable implementation;
    address public immutable vaultFactory;

    event HandoffLauncherCreated(
        address indexed launcher, address indexed organiser, address indexed charity, uint256 passRoot, uint32 passCount
    );

    error ZeroAddress();
    error InvalidData();
    error InvalidTerms();
    error QuoteNotSupported(address quoteToken);
    error SaleTooSmall(uint256 poolUsd);
    error NotApprovedByCharity();
    error LaunchersAreImmutable();

    constructor(address vaultFactory_) EIP712("Handoff", "1") {
        if (vaultFactory_ == address(0)) revert ZeroAddress();
        vaultFactory = vaultFactory_;
        implementation = address(new HandoffLauncher());
    }

    /// @notice The EIP-712 digest a charity signs to approve `t` for `organiser`.
    function approvalDigest(address organiser, HandoffTerms memory t) public view returns (bytes32) {
        // Split in two to stay under the compiler's stack limit; the encoding is the same.
        bytes memory head = abi.encode(
            APPROVAL_TYPEHASH,
            organiser,
            keccak256(bytes(t.name)),
            keccak256(bytes(t.symbol)),
            keccak256(bytes(t.meta)),
            t.salt
        );
        bytes memory tail =
            abi.encode(t.quoteToken, t.ticketPrice, t.ticketCount, t.saleDuration, t.charity, t.passRoot, t.passCount);
        return _hashTypedDataV4(keccak256(bytes.concat(head, tail)));
    }

    /// @dev `data` is `abi.encode(HandoffTerms, bytes signature)`. `organiser` is whoever called the Portal.
    function _newLauncher(address organiser, bytes calldata data) internal override returns (address launcher) {
        (HandoffTerms memory t, bytes memory signature) = abi.decode(data, (HandoffTerms, bytes));
        if (keccak256(abi.encode(t, signature)) != keccak256(data)) revert InvalidData();
        _check(t);
        if (!SignatureChecker.isValidSignatureNow(t.charity, approvalDigest(organiser, t), signature)) {
            revert NotApprovedByCharity();
        }

        launcher = LibClone.cloneDeterministic(implementation, t.salt);
        HandoffLauncher(launcher).initialize{value: msg.value}(organiser, vaultFactory, t);
        emit HandoffLauncherCreated(launcher, organiser, t.charity, t.passRoot, t.passCount);
    }

    function _check(HandoffTerms memory t) internal view {
        if (
            bytes(t.name).length == 0 || bytes(t.name).length > 64 || bytes(t.symbol).length == 0
                || bytes(t.symbol).length > 16 || bytes(t.meta).length > 128 || t.salt == bytes32(0)
                || t.charity == address(0) || t.passRoot == 0 || t.passRoot >= FIELD || t.passCount < MIN_PASSES
                || t.passCount > MAX_PASSES || t.ticketPrice == 0 || t.ticketCount == 0 || t.ticketCount > MAX_TICKETS
                || t.saleDuration < MIN_SALE || t.saleDuration > MAX_SALE
        ) revert InvalidTerms();

        (bool enabled, uint256 price) = IQuoteConfig(_getHub()).launchQuoteConfig(0, t.quoteToken);
        if (t.quoteToken == address(0) || !enabled) revert QuoteNotSupported(t.quoteToken);
        // Half the raise seeds the pool. This assumes an 18-decimal quote token, which test USD is.
        uint256 poolUsd = t.ticketPrice * t.ticketCount / 2 * price / 1e18;
        if (poolUsd < MIN_POOL_USD) revert SaleTooSmall(poolUsd);
        // Round 1 opens inside the launch. A share below the vault's minimum would make the launch revert.
        uint256 raised = t.ticketPrice * t.ticketCount;
        if ((raised - raised / 2) / t.passCount < MIN_SHARE) revert InvalidTerms();
    }

    /// @inheritdoc LauncherFactoryBase
    function upgradeVaultImplementation(address) external pure override {
        revert LaunchersAreImmutable();
    }

    /// @inheritdoc LauncherFactoryBase
    function launcherDataSchema() external pure override returns (LauncherDataSchema memory schema) {
        schema.description =
            "Handoff cause launch. Equal donor tickets; half the raise seeds the pool and half goes to anonymous recipients approved by a charity. data = abi.encode(terms, charitySignature). Use the Handoff app: the terms must be signed by the charity.";
        FieldDescriptor[] memory f = new FieldDescriptor[](12);
        f[0] = FieldDescriptor("name", "string", "Token name", 0);
        f[1] = FieldDescriptor("symbol", "string", "Token symbol", 0);
        f[2] = FieldDescriptor("meta", "string", "Metadata URI", 0);
        f[3] = FieldDescriptor("salt", "bytes32", "Vanity-mined launch salt", 0);
        f[4] = FieldDescriptor("quoteToken", "address", "Enabled ERC20 quote token", 0);
        f[5] = FieldDescriptor("ticketPrice", "uint256", "Price of one donor ticket", 18);
        f[6] = FieldDescriptor("ticketCount", "uint32", "Tickets that fill the sale", 0);
        f[7] = FieldDescriptor("saleDuration", "uint32", "Seconds before refunds open", 0);
        f[8] = FieldDescriptor("charity", "address", "Charity that signed the terms", 0);
        f[9] = FieldDescriptor("passRoot", "uint256", "Merkle root of the recipients' passes", 0);
        f[10] = FieldDescriptor("passCount", "uint32", "Number of passes", 0);
        f[11] = FieldDescriptor("signature", "bytes", "Charity's EIP-712 signature", 0);
        schema.fields = f;
    }
}
