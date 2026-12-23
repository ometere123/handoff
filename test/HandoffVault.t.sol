// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";

import {HandoffVault} from "../src/handoff/HandoffVault.sol";

contract VaultUSD is ERC20 {
    constructor() ERC20("USD", "USD") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @dev Stands in for the Launcher: only what the vault reads from it.
contract MockSale {
    uint256 public passRoot;
    uint32 public passCount;
    address public charity = address(0xC4A417);
    address public quoteToken;

    constructor(uint256 root_, uint32 count_, address quote_) {
        passRoot = root_;
        passCount = count_;
        quoteToken = quote_;
    }
}

/// @notice The vault's rules, with real Semaphore proofs and verifier. No network and no mocked verification.
contract HandoffVaultTest is Test {
    uint256 internal constant SHARE = 80 ether;

    struct Proof {
        uint256 nullifier;
        uint256[8] points;
    }

    HandoffVault internal vault;
    VaultUSD internal usd;
    address internal recipient;
    string internal json;

    function setUp() public {
        json = vm.readFile("test/fixtures/handoffvault.json");
        recipient = vm.parseJsonAddress(json, ".recipient");
        vm.chainId(97);
        usd = new VaultUSD();
    }

    /// @dev The proofs name one vault address. The implementation's code is put there, with fresh storage.
    function _deploy(uint32 passCount) internal {
        HandoffVault built = new HandoffVault(ISemaphoreVerifier(address(new SemaphoreVerifier())));
        vault = HandoffVault(payable(vm.parseJsonAddress(json, ".contractAddress")));
        vm.etch(address(vault), address(built).code);
        MockSale sale = new MockSale(vm.parseJsonUint(json, ".root"), passCount, address(usd));
        vault.initialize(address(0x7777), address(sale));
    }

    function _fundAndOpen(uint256 amount) internal returns (uint256 id) {
        usd.mint(address(vault), amount);
        id = vault.openRound();
    }

    function test_eachPassClaimsOneEqualSharePerRound() public {
        _deploy(20);
        assertEq(_fundAndOpen(20 * SHARE), 1);

        _claim(1, ".round1Pass3");
        _claim(1, ".round1Pass11");
        assertEq(usd.balanceOf(recipient), 2 * SHARE);
        assertEq(vault.totalPaid(), 2 * SHARE);
        assertEq(vault.reserved(), 18 * SHARE);

        Proof memory p = _proof(".round1Pass3");
        vm.expectRevert(HandoffVault.AlreadyClaimed.selector);
        this.claimExternal(1, p, recipient);

        // Later revenue makes a second round, and the same pass takes its share of that one too.
        assertEq(_fundAndOpen(20 * 5 ether), 2);
        _claim(2, ".round2Pass3");
        assertEq(usd.balanceOf(recipient), 2 * SHARE + 5 ether);
        _assertBooksBalance();
    }

    function test_aProofWorksOnlyForItsRoundAndWallet() public {
        _deploy(20);
        _fundAndOpen(20 * SHARE);
        _fundAndOpen(20 * SHARE);
        Proof memory p = _proof(".round1Pass3");

        vm.expectRevert(HandoffVault.InvalidProof.selector);
        this.claimExternal(1, p, address(0xBAD));
        vm.expectRevert(HandoffVault.InvalidProof.selector);
        this.claimExternal(2, p, recipient);
    }

    function test_aListWithMorePassesThanApprovedCannotOverdraw() public {
        // The charity said two passes, but the root holds twenty.
        _deploy(2);
        _fundAndOpen(2 * SHARE);
        _fundAndOpen(2 * SHARE);
        _claim(1, ".round1Pass3");
        _claim(1, ".round1Pass11");

        Proof memory third = _proof(".round1Pass17");
        vm.expectRevert(HandoffVault.RoundFullyClaimed.selector);
        this.claimExternal(1, third, recipient);
        assertEq(vault.reserved(), 2 * SHARE, "round 2 is untouched");
    }

    function test_unclaimedSharesReturnToThePotAfter90Days() public {
        _deploy(20);
        _fundAndOpen(20 * SHARE);
        _claim(1, ".round1Pass3");

        vm.expectRevert(HandoffVault.ClaimWindowOpen.selector);
        vault.closeRound(1);

        vm.warp(block.timestamp + 90 days);
        Proof memory late = _proof(".round1Pass11");
        vm.expectRevert(HandoffVault.ClaimWindowClosed.selector);
        this.claimExternal(1, late, recipient);

        vault.closeRound(1);
        assertEq(vault.unallocated(), 19 * SHARE);
        assertEq(vault.reserved(), 0);
        assertEq(usd.balanceOf(address(vault)), 19 * SHARE, "nothing left the vault");
        vm.expectRevert(HandoffVault.NoSuchRound.selector);
        vault.closeRound(1);

        assertEq(vault.openRound(), 2);
        _assertBooksBalance();
    }

    function test_noRoundUntilEveryShareIsAtLeastOneDollar() public {
        _deploy(20);
        usd.mint(address(vault), 20 ether - 1);
        vm.expectRevert(HandoffVault.NothingToOpen.selector);
        vault.openRound();
        usd.mint(address(vault), 1);
        vault.openRound();
    }

    function test_remaindersStayInThePotAndNothingIsCountedTwice() public {
        _deploy(20);
        usd.mint(address(vault), 100 ether + 7);
        vault.sync();
        (bool ok,) = address(vault).call("");
        assertTrue(ok, "Flap's ping");
        assertEq(vault.totalReceived(), 100 ether + 7);
        vault.openRound();
        assertEq(vault.unallocated(), 7);
        _assertBooksBalance();
    }

    function test_nativeValueIsRefused() public {
        _deploy(20);
        (bool ok,) = address(vault).call{value: 1}("");
        assertFalse(ok);
    }

    function _assertBooksBalance() internal view {
        assertEq(usd.balanceOf(address(vault)), vault.unallocated() + vault.reserved(), "balance matches the books");
        assertEq(vault.totalReceived(), vault.unallocated() + vault.reserved() + vault.totalPaid(), "nothing is lost");
    }

    function claimExternal(uint256 round, Proof memory p, address to) external {
        vault.claim(round, 5, p.nullifier, p.points, to);
    }

    function _claim(uint256 round, string memory key) internal {
        Proof memory p = _proof(key);
        vault.claim(round, 5, p.nullifier, p.points, recipient);
    }

    function _proof(string memory key) internal view returns (Proof memory p) {
        p.nullifier = vm.parseJsonUint(json, string.concat(key, ".nullifier"));
        uint256[] memory points = vm.parseJsonUintArray(json, string.concat(key, ".points"));
        for (uint256 i; i < 8; ++i) {
            p.points[i] = points[i];
        }
    }
}
