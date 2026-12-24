"use client";

import {useCallback, useEffect, useState} from "react";
import {
  BaseError, ContractFunctionRevertedError, UserRejectedRequestError, createPublicClient, createWalletClient, custom,
  getAddress, http, type Abi, type Address, type EIP1193Provider, type Hash,
} from "viem";
import {bscTestnet} from "viem/chains";
import {DEFAULT_RPC_URL, EXPLORER} from "./deployment";

declare global {
  interface Window {
    ethereum?: EIP1193Provider;
  }
}

export const rpcUrl: string = process.env.NEXT_PUBLIC_RPC_URL || DEFAULT_RPC_URL;
export const client = createPublicClient({chain: bscTestnet, transport: http(rpcUrl), batch: {multicall: true}});

export const txUrl = (hash: string) => `${EXPLORER}/tx/${hash}`;
export const addressUrl = (address: string) => `${EXPLORER}/address/${address}`;

export function walletClient(account: Address) {
  if (!window.ethereum) throw new Error("No wallet found.");
  return createWalletClient({account, chain: bscTestnet, transport: custom(window.ethereum)});
}

async function useTestnet() {
  const provider = window.ethereum!;
  const chainId = "0x61";
  if ((await provider.request({method: "eth_chainId"})) === chainId) return;
  try {
    await provider.request({method: "wallet_switchEthereumChain", params: [{chainId}]});
  } catch (error) {
    if ((error as {code?: number}).code !== 4902) throw error;
    await provider.request({method: "wallet_addEthereumChain", params: [{
      chainId, chainName: "BNB Smart Chain Testnet", nativeCurrency: {name: "tBNB", symbol: "tBNB", decimals: 18},
      rpcUrls: [DEFAULT_RPC_URL], blockExplorerUrls: [EXPLORER],
    }]});
  }
}

export function useWallet() {
  const [account, setAccount] = useState<Address>();

  useEffect(() => {
    const provider = window.ethereum;
    if (!provider?.on) return;
    const changed = (accounts: Address[]) => setAccount(accounts[0] && getAddress(accounts[0]));
    provider.on("accountsChanged", changed);
    return () => provider.removeListener?.("accountsChanged", changed);
  }, []);

  const connect = useCallback(async () => {
    if (!window.ethereum) throw new Error("No wallet found. Install a browser wallet such as MetaMask or Rabby.");
    const [first] = await window.ethereum.request({method: "eth_requestAccounts"});
    await useTestnet();
    const address = getAddress(first);
    setAccount(address);
    return address;
  }, []);

  return {account, connect};
}

type Call = {address: Address; abi: Abi; functionName: string; args?: readonly unknown[]; value?: bigint};

/** Sends one contract call from the connected wallet and waits for it to succeed. */
export async function send(account: Address, call: Call): Promise<Hash> {
  await useTestnet();
  // Head room matters: the last ticket carries the whole launch, about five million gas.
  const gas = ((await client.estimateContractGas({...call, account} as never)) * 125n) / 100n;
  const hash = await walletClient(account).writeContract({...call, gas} as never);
  const receipt = await client.waitForTransactionReceipt({hash});
  if (receipt.status !== "success") throw new Error("The transaction was reverted on chain.");
  return hash;
}

const REASONS: Record<string, string> = {
  AlreadyClaimed: "This pass has already claimed this round.",
  InvalidProof: "The proof does not match an approved pass for this round and wallet.",
  RoundFullyClaimed: "Every share of this round has been claimed.",
  ClaimWindowClosed: "The claim window for this round has closed.",
  NoSuchRound: "That round does not exist.",
  SaleClosed: "The sale is closed.",
  NothingToRefund: "This wallet has nothing to refund.",
  NothingToClaim: "This wallet has no coins to take.",
  NothingToOpen: "Not enough has arrived yet for a new round.",
  NotApprovedByCharity: "The signature does not match these terms, this organiser and this charity.",
  InvalidTerms: "These terms are outside the allowed limits.",
  SaleTooSmall: "The sale is too small for Flap to open a pool.",
  NotAHandoffVault: "The relayer only serves Handoff vaults.",
  NoRelayer: "No relayer is configured on this site.",
  RelayFailed: "The relayer could not send the transaction. Try again.",
};
export const reason = (name: string) => REASONS[name] ?? `Refused (${name}).`;

export function errorText(error: unknown): string {
  if (error instanceof BaseError) {
    if (error.walk((e) => e instanceof UserRejectedRequestError)) return "You cancelled in your wallet.";
    const reverted = error.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError && reverted.data) return reason(reverted.data.errorName);
    return error.shortMessage;
  }
  if ((error as {code?: number})?.code === 4001) return "You cancelled in your wallet.";
  return error instanceof Error ? error.message : "Something went wrong.";
}
