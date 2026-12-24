import type {Metadata} from "next";
import {PassView} from "@/components/PassView";

export const metadata: Metadata = {title: "My pass"};

export default function PassPage() {
  return <PassView />;
}
