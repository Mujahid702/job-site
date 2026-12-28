import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const supabase = await createClient();

    // 1. Authenticate user session
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized login session required" },
        { status: 401 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { questionId, selectedOptionText, selectedOptionId } = body;

    if (!questionId || (!selectedOptionText && !selectedOptionId)) {
      return NextResponse.json(
        { success: false, message: "Missing questionId or selected option parameter" },
        { status: 400 }
      );
    }

    // 2. Fetch authoritative solution from database on server
    const { data: qData, error: qErr } = await supabase
      .from("assessment_questions")
      .select(`
        id,
        correct_answer_text,
        explanation,
        options:assessment_options(id, option_text, is_correct)
      `)
      .eq("id", questionId)
      .maybeSingle();

    let question = qData;

    // Fallback: Check preset questions if not stored in DB
    if (!question) {
      const { PRESET_QUESTIONS } = await import("@/lib/db/assessment");
      const preset = PRESET_QUESTIONS.find(pq => pq.id === questionId);
      if (preset) {
        question = {
          id: preset.id,
          correct_answer_text: preset.correct_answer_text || "",
          explanation: preset.explanation || "",
          options: preset.options || []
        } as any;
      }
    }

    if (!question) {
      return NextResponse.json({ success: false, message: "Question not found" }, { status: 404 });
    }

    // 3. Server-side authoritative evaluation
    let isCorrect = false;

    if (selectedOptionId) {
      const matchedOption = question.options?.find((o: any) => o.id === selectedOptionId);
      if (matchedOption) {
        isCorrect = Boolean(matchedOption.is_correct);
      }
    }

    if (!isCorrect && selectedOptionText) {
      const matchedByText = question.options?.find(
        (o: any) => o.option_text === selectedOptionText && o.is_correct
      );
      const matchedByAnswerText =
        (question.correct_answer_text || "").trim().toLowerCase() ===
        (selectedOptionText || "").trim().toLowerCase();

      isCorrect = Boolean(matchedByText || matchedByAnswerText);
    }

    const correctAnswer =
      question.correct_answer_text ||
      question.options?.find((o: any) => o.is_correct)?.option_text ||
      "";

    return NextResponse.json({
      success: true,
      isCorrect,
      explanation: question.explanation || (isCorrect ? "Correct answer!" : "Review this concept."),
      correctAnswer
    });

  } catch (err: any) {
    console.error("[Evaluate MCQ Route Error]:", err);
    return NextResponse.json(
      { success: false, message: err.message || "Failed to evaluate answer" },
      { status: 500 }
    );
  }
}
