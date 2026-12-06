import { NextResponse } from "next/server";
import { requireApiUser, AuthError } from "@/lib/auth";
import { getCompanyContacts } from "@/lib/companies/contacts";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireApiUser();
    const { id } = await context.params;
    const contacts = await getCompanyContacts(id);
    return NextResponse.json({ contacts });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to load contacts." }, { status: 400 });
  }
}
