import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/local-link";
import { BlogForm } from "@/components/blog-form";
import { ConfirmForm } from "@/components/confirm-form";
import { Badge, Card, PageHeader } from "@/components/ui";
import { requireDoctor } from "@/lib/auth";
import { localized, reviewState, REVIEW_TONE, type BlogCategory, type BlogImage, type BlogPost } from "@/lib/blog";
import { getI18n } from "@/lib/i18n/server";
import { deleteDoctorPost, updateDoctorPost } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("doctor.blog.edit") };
}

export default async function EditDoctorPostPage({ params }: PageProps<"/doctor/blog/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { supabase, user } = await requireDoctor();
  const { t, locale } = await getI18n();
  const [{ data }, { data: categories }, { data: images }] = await Promise.all([
    supabase.from("blog_posts").select("*").eq("id", id).eq("submitted_by", user.id).maybeSingle(),
    supabase.from("blog_categories").select("*").order("sort_order"),
    supabase.from("blog_images").select("*").order("created_at", { ascending: false }),
  ]);
  const post = data as BlogPost | null;
  if (!post) notFound();
  const state = reviewState(post);

  return (
    <>
      <PageHeader
        title={localized(post, locale).title || t("doctor.blog.edit")}
        action={<Link href="/doctor/blog" className="text-sm text-stone-500 hover:text-stone-900">{t("common.back")}</Link>}
      />
      <div className="mb-4 flex max-w-3xl flex-wrap items-center gap-2 text-sm" data-testid="doctor-post-state">
        <Badge tone={REVIEW_TONE[state]}>{t(`doctor.blog.state.${state}`)}</Badge>
        <span className="text-stone-600">{t(`doctor.blog.stateHint.${state}`)}</span>
      </div>
      {state === "rejected" && post.review_note && (
        <div role="status" className="mb-4 max-w-3xl rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p className="font-medium">{t("doctor.blog.adminNote")}</p>
          <p className="mt-1 whitespace-pre-line">{post.review_note}</p>
        </div>
      )}

      {state === "published" ? (
        <Card className="max-w-3xl">
          <p className="text-sm text-stone-600">
            {t("doctor.blog.publishedLocked")}{" "}
            <Link href={`/blog/${post.slug}`} className="font-medium text-emerald-700 hover:underline">{t("admin.blog.view")}</Link>
          </p>
        </Card>
      ) : (
        <>
          <Card className="max-w-3xl">
            <BlogForm
              mode="doctor"
              action={updateDoctorPost}
              submitLabel={t("doctor.blog.save")}
              post={post}
              categories={(categories ?? []) as BlogCategory[]}
              tags={[]}
              images={(images ?? []) as BlogImage[]}
            />
          </Card>
          <div className="mt-4 max-w-3xl">
            <ConfirmForm
              action={deleteDoctorPost}
              fields={{ id: post.id }}
              confirm={t("admin.blog.confirmDelete", { title: localized(post, locale).title })}
              label={t("common.delete")}
              variant="danger"
              successHref="/doctor/blog"
            />
          </div>
        </>
      )}
    </>
  );
}
