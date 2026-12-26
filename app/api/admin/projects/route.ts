import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { verifyAdmin } from "@/lib/auth";
import { saveCompany, deleteCompany, getProjectCompanies } from "@/lib/db/projects";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const authResult = await verifyAdmin();
    if (!authResult.authorized) {
      return authResult.response || NextResponse.json({ error: "Access denied. Admin role required." }, { status: 403 });
    }

    const list = await getProjectCompanies();
    return NextResponse.json({ success: true, data: list });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to load companies." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authResult = await verifyAdmin();
    if (!authResult.authorized) {
      return authResult.response || NextResponse.json({ error: "Access denied. Admin role required." }, { status: 403 });
    }

    const supabase = await createClient();

    const body = await request.json().catch(() => ({}));
    const { id, name, priority_skills, focus, description } = body;

    if (!name || !priority_skills || !focus || !description) {
      return NextResponse.json({ error: "All fields are required." }, { status: 400 });
    }

    const result = await saveCompany({ id, name, priority_skills, focus, description }, supabase);
    if (!result.success) {
      throw new Error(result.error);
    }

    return NextResponse.json({ success: true, message: "Company saved successfully." });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to save company." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const authResult = await verifyAdmin();
    if (!authResult.authorized) {
      return authResult.response || NextResponse.json({ error: "Access denied. Admin role required." }, { status: 403 });
    }

    const supabase = await createClient();

    const url = new URL(request.url);
    const id = url.searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "Company ID parameter is missing." }, { status: 400 });
    }

    const result = await deleteCompany(id, supabase);
    if (!result.success) {
      throw new Error(result.error);
    }

    return NextResponse.json({ success: true, message: "Company deleted successfully." });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || "Failed to delete company." }, { status: 500 });
  }
}
