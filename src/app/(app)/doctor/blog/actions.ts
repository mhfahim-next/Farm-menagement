"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireDoctor } from "@/lib/auth";
import { slugify } from "@/lib/blog";
import { str } from "@/lib/form";
import { getI18n } from "@/lib/i18n/server";
import type { ActionState } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;

/** A web address for a new article; the admin can change it before publishing. */
function newSlug(title: string | null, attempt: number) {
  const base = slugify(title ?? "").slice(0, 60).replace(/-+$/, "") || "vet-article";
  return attempt === 0 && base !== "vet-article" ? base : `${base}-${Math.random().toString(36).slice(2, 7)}`;
}

async function save(formData: FormData): Promise<{ error?: string; id?: string }> {
  const { supabase, profile } = await requireDoctor();
  const { t } = await getI18n();
  if (!profile.doctor_verified) return { error: t("doctor.blog.notVerified") };

  const id = str(formData, "id");
  const v = {
    title_en: str(formData, "title_en"),
    title_bn: str(formData, "title_bn"),
    summary_en: str(formData, "summary_en"),
    summary_bn: str(formData, "summary_bn"),
    body_en: str(formData, "body_en"),
    body_bn: str(formData, "body_bn"),
    category_id: str(formData, "category_id"),
    cover_image_id: str(formData, "cover_image_id"),
  };
  if (!((v.title_en && v.body_en) || (v.title_bn && v.body_bn))) return { error: t("admin.blog.errContent") };

  // A taken address only matters for a new article: try a few with a random ending.
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await supabase.rpc("doctor_save_blog_post", {
      p_id: id && UUID.test(id) ? id : null,
      p_slug: newSlug(v.title_en, attempt),
      p_title_en: v.title_en,
      p_title_bn: v.title_bn,
      p_summary_en: v.summary_en,
      p_summary_bn: v.summary_bn,
      p_body_en: v.body_en,
      p_body_bn: v.body_bn,
      p_category_id: v.category_id && UUID.test(v.category_id) ? v.category_id : null,
      p_cover_image_id: v.cover_image_id && UUID.test(v.cover_image_id) ? v.cover_image_id : null,
      p_submit: formData.get("submit") === "on",
    });
    if (!error) {
      revalidatePath("/doctor/blog", "layout");
      revalidatePath("/admin/blog", "layout");
      return { id: data as string };
    }
    if (error.code !== "23505" || id) return { error: error.code === "P0002" ? t("doctor.blog.locked") : error.message };
  }
  return { error: t("common.errorGeneric") };
}

export async function createDoctorPost(_: ActionState, formData: FormData): Promise<ActionState> {
  const r = await save(formData);
  if (r.error) return { error: r.error };
  redirect(`/doctor/blog/${r.id}`);
}

export async function updateDoctorPost(_: ActionState, formData: FormData): Promise<ActionState> {
  const { t } = await getI18n();
  const r = await save(formData);
  if (r.error) return { error: r.error };
  return { success: t(formData.get("submit") === "on" ? "doctor.blog.sent" : "doctor.blog.savedDraft") };
}

export async function deleteDoctorPost(_: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase } = await requireDoctor();
  const { t } = await getI18n();
  const id = str(formData, "id");
  if (!id || !UUID.test(id)) return { error: t("common.errorGeneric") };
  const { error } = await supabase.rpc("doctor_delete_blog_post", { p_id: id });
  if (error) return { error: error.code === "P0002" ? t("doctor.blog.locked") : error.message };
  revalidatePath("/doctor/blog", "layout");
  revalidatePath("/admin/blog", "layout");
  return { success: t("admin.blog.deleted") };
}
