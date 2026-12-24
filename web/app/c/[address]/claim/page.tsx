import type {Metadata} from "next";
import {ClaimView} from "@/components/ClaimView";

export const metadata: Metadata = {title: "Claim your share", robots: {index: false}};

export default async function ClaimPage({params}: {params: Promise<{address: string}>}) {
  const {address} = await params;
  return <ClaimView key={address} launcher={address} />;
}
