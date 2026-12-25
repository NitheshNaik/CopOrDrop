import { redirect } from "next/navigation";

/** A personal tool opens on what it's used for every day. */
export default function Home() {
  redirect("/outfits");
}
