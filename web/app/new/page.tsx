import type {Metadata} from "next";
import {NewView} from "@/components/NewView";

export const metadata: Metadata = {title: "Start a cause"};

export default function NewCausePage() {
  return <NewView />;
}
