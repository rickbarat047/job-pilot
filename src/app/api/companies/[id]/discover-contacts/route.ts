import { NextResponse } from "next/server";
import { requireApiUser, AuthError } from "@/lib/auth";
import { discoverCompanyContacts } from "@/lib/companies/contacts";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireApiUser();
    const { id } = await context.params;
    const contacts = await discoverCompanyContacts(id);
    return NextResponse.json({ contacts });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to discover contacts." }, { status: 400 });
  }
}
