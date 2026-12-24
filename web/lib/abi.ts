import {parseAbi} from "viem";

export const usdAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address who) view returns (uint256)",
]);

export const portalAbi = parseAbi([
  "function SALT_LOCK_FEE() view returns (uint256)",
  "function newLauncher(address factory, bytes data) payable returns (address)",
  "function getLauncher(address launcher) view returns ((address launcherFactory))",
  "function getLaunchVault(address token) view returns (address vault, address vaultFactory)",
  "function launchQuoteConfig(uint8 kind, address quoteToken) view returns (bool enabled, uint256 quotePriceUsd)",
  "error VanityAddressRequirementNotMet(address token)",
]);

export const launcherAbi = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function organiser() view returns (address)",
  "function charity() view returns (address)",
  "function quoteToken() view returns (address)",
  "function ticketPrice() view returns (uint256)",
  "function ticketCount() view returns (uint32)",
  "function ticketsSold() view returns (uint32)",
  "function passCount() view returns (uint32)",
  "function passRoot() view returns (uint256)",
  "function saleDeadline() view returns (uint64)",
  "function launched() view returns (bool)",
  "function token() view returns (address)",
  "function pool() view returns (address)",
  "function vault() view returns (address)",
  "function ticketsOf(address donor) view returns (uint32)",
  "function tokensClaimed(address donor) view returns (bool)",
  "function buyTicket()",
  "function refund()",
  "function claimTokens()",
  "error SaleClosed()",
  "error QuoteShortfall()",
  "error RefundUnavailable()",
  "error NothingToRefund()",
  "error NotLaunched()",
  "error NothingToClaim()",
]);

export const launcherFactoryAbi = parseAbi([
  "error InvalidData()",
  "error InvalidTerms()",
  "error QuoteNotSupported(address quoteToken)",
  "error SaleTooSmall(uint256 poolUsd)",
  "error NotApprovedByCharity()",
]);

export const vaultAbi = parseAbi([
  "function taxToken() view returns (address)",
  "function passCount() view returns (uint32)",
  "function passRoot() view returns (uint256)",
  "function totalReceived() view returns (uint256)",
  "function totalPaid() view returns (uint256)",
  "function totalClaims() view returns (uint32)",
  "function reserved() view returns (uint256)",
  "function roundCount() view returns (uint256)",
  "function rounds(uint256 id) view returns (uint128 share, uint64 openedAt, uint32 claims, bool closed)",
  "function openRound() returns (uint256)",
  "function claim(uint256 round, uint256 depth, uint256 nullifier, uint256[8] points, address recipient)",
  "error ZeroAddress()",
  "error NothingToOpen()",
  "error NoSuchRound()",
  "error ClaimWindowClosed()",
  "error RoundFullyClaimed()",
  "error AlreadyClaimed()",
  "error InvalidProof()",
]);
