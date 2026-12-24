import type {Metadata} from "next";
import {CauseView} from "@/components/CauseView";
import causes from "@/public/causes.json";

type Props = {params: Promise<{address: string}>};

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const {address} = await params;
  const cause = causes.find((c) => c.launcher.toLowerCase() === address.toLowerCase());
  return cause ? {title: cause.title, description: cause.story} : {title: "Cause"};
}

export default async function CausePage({params}: Props) {
  const {address} = await params;
  return <CauseView key={address} launcher={address} />;
}
