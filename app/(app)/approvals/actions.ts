"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { tx } from "@/lib/db";
import { vote } from "@/lib/approvals";
import { done, fail } from "@/lib/flash";

export async function castVote(fd: FormData) {
  const user = await requireUser("partner");
  const id = Number(fd.get("id"));
  const decision = fd.get("decision") === "reject" ? "reject" : "approve";
  let r = "";
  try {
    r = await tx((d) => vote(d, user, id, decision, String(fd.get("note") ?? "") || undefined));
  } catch (e: any) {
    fail("/approvals", e.message);
  }
  revalidatePath("/approvals");
  done("/approvals", r === "approved" ? "اتوافق واتنفذ" : r === "rejected" ? "اترفض" : "صوتك اتسجل، مستني باقي المسؤولين");
}
