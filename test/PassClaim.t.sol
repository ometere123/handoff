// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";
import {ISemaphoreVerifier} from "@semaphore-protocol/contracts/interfaces/ISemaphoreVerifier.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";

import {PassClaim} from "../src/spike/PassClaim.sol";

contract MockUSD is ERC20 {
    constructor() ERC20("USD", "USD") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @notice Runs PassClaim against real Semaphore proofs from `spikes/proof/fixtures.mjs`. No mocked verifier and no
///         network.
contract PassClaimTest is Test {
    /// @dev Order of the SNARK scalar field.
    uint256 internal constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    uint256 internal constant SHARE = 80 ether;

    struct Proof {
        uint256 nullifier;
        uint256[8] points;
    }

    PassClaim internal claims;
    MockUSD internal usd;
    address internal recipient;
    string internal json;

    function setUp() public {
        json = vm.readFile("test/fixtures/passclaim.json");
        recipient = vm.parseJsonAddress(json, ".recipient");
        vm.chainId(97);

        usd = new MockUSD();
        PassClaim built = new PassClaim(
            ISemaphoreVerifier(address(new SemaphoreVerifier())), usd, vm.parseJsonUint(json, ".root"), 20, SHARE
        );
        // The proofs name one contract address, so put the code there. Its settings are immutables and move with it.
        claims = PassClaim(vm.parseJsonAddress(json, ".contractAddress"));
        vm.etch(address(claims), address(built).code);
        usd.mint(address(claims), 20 * SHARE);
    }

    function test_aPassClaimsOnce() public {
        Proof memory p = _proof(".first");
        _claim(p, recipient);
        assertEq(usd.balanceOf(recipient), SHARE);
        assertEq(claims.claimCount(), 1);

        vm.expectRevert(PassClaim.AlreadyClaimed.selector);
        this.claimExternal(p, recipient);
    }

    function test_aFreshProofFromTheSamePassIsStillRefused() public {
        _claim(_proof(".first"), recipient);
        Proof memory again = _proof(".firstAgain");
        assertEq(again.nullifier, _proof(".first").nullifier, "one pass, one nullifier per round");

        vm.expectRevert(PassClaim.AlreadyClaimed.selector);
        this.claimExternal(again, recipient);
    }

    function test_anotherPassClaimsItsOwnShare() public {
        _claim(_proof(".first"), recipient);
        _claim(_proof(".second"), recipient);
        assertEq(usd.balanceOf(recipient), 2 * SHARE);
    }

    function test_theSubmitterCannotRedirectTheMoney() public {
        Proof memory p = _proof(".first");
        vm.expectRevert(PassClaim.InvalidProof.selector);
        this.claimExternal(p, address(0xBAD));
    }

    function test_aPassThatIsNotOnTheListIsRefused() public {
        Proof memory p = _proof(".outsider");
        vm.expectRevert(PassClaim.InvalidProof.selector);
        this.claimExternal(p, recipient);
    }

    function test_aReEncodedNullifierIsRefused() public {
        Proof memory p = _proof(".first");
        _claim(p, recipient);
        p.nullifier += FIELD;
        vm.expectRevert(PassClaim.InvalidProof.selector);
        this.claimExternal(p, recipient);
    }

    function test_aProofForAnotherChainIsRefused() public {
        Proof memory p = _proof(".first");
        vm.chainId(56);
        vm.expectRevert(PassClaim.InvalidProof.selector);
        this.claimExternal(p, recipient);
    }

    function claimExternal(Proof memory p, address to) external {
        _claim(p, to);
    }

    function _claim(Proof memory p, address to) internal {
        claims.claim(5, p.nullifier, p.points, to);
    }

    function _proof(string memory key) internal view returns (Proof memory p) {
        p.nullifier = vm.parseJsonUint(json, string.concat(key, ".nullifier"));
        uint256[] memory points = vm.parseJsonUintArray(json, string.concat(key, ".points"));
        for (uint256 i; i < 8; ++i) {
            p.points[i] = points[i];
        }
    }
}
