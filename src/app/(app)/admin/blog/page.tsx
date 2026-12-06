import type { Metadata } from "next";
import Link from "@/components/local-link";
import { ConfirmForm } from "@/components/confirm-form";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, Table, Td } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { localized, pickLang, reviewState, REVIEW_TONE, type BlogCategory, type BlogPost } from "@/lib/blog";
import { BlogAdminTabs } from "./tabs";
import { getI18n } from "@/lib/i18n/server";
import { deleteBlogPost, togglePublishBlogPost } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("admin.blog.title") };
}

export default async function AdminBlogPage() {
  const { supabase } = await requireSuperAdmin();
  const { t, f, locale } = await getI18n();
  const { data } = await supabase
    .from("blog_posts")
    .select("id, slug, title_en, title_bn, summary_en, summary_bn, body_en, body_bn, published, published_at, created_at, updated_at, submitted_by, review_status, author_name, category:blog_categories(*)")
    // A doctor's draft is theirs until they send it.
    .or("review_status.is.null,review_status.neq.draft")
    .order("created_at", { ascending: false });
  const all = (data ?? []) as unknown as (BlogPost & { category: BlogCategory | null })[];
  // Articles waiting for review come first.
  const posts = [...all.filter((p) => p.review_status === "pending"), ...all.filter((p) => p.review_status !== "pending")];
  const waiting = all.filter((p) => p.review_status === "pending").length;

  return (
    <>
      <PageHeader
        title={t("admin.blog.title")}
        description={t("admin.blog.desc")}
        action={<ButtonLink href="/admin/blog/new">{t("admin.blog.new")}</ButtonLink>}
      />
      <BlogAdminTabs active="posts" />
      {waiting > 0 && (
        <p role="status" className="mb-4 rounded-lg bg-sky-50 px-4 py-3 text-sm font-medium text-sky-900" data-testid="blog-waiting">
          {t("admin.blog.waiting", { n: waiting })}
        </p>
      )}
      <Card>
        {posts.length === 0 ? (
          <EmptyState title={t("admin.blog.empty")} />
        ) : (
          <Table head={[t("admin.blog.colTitle"), t("admin.blog.colStatus"), t("admin.blog.colDate"), ""]}>
            {posts.map((p) => {
              const v = localized(p, locale);
              return (
                <tr key={p.id}>
                  <Td>
                    <Link href={`/admin/blog/${p.id}`} className="font-medium text-emerald-700 hover:underline">{v.title}</Link>
                    <span className="block text-xs text-stone-500">
                      /blog/{p.slug}
                      {p.category && <> · {pickLang(p.category, "name", locale)}</>}
                      {p.submitted_by && p.author_name && <> · {t("admin.blog.byDoctor", { name: p.author_name })}</>}
                    </span>
                  </Td>
                  <Td>
                    {p.submitted_by && !p.published ? (
                      <Badge tone={REVIEW_TONE[reviewState(p)]}>{t(`admin.blog.review.${reviewState(p)}`)}</Badge>
                    ) : (
                      <Badge tone={p.published ? "green" : "amber"}>{p.published ? t("admin.blog.statusPublished") : t("admin.blog.statusDraft")}</Badge>
                    )}
                  </Td>
                  <Td>{f.date(p.published_at ?? p.created_at)}</Td>
                  <Td>
                    <span className="flex flex-wrap justify-end gap-2">
                      <Link href={`/blog/${p.slug}`} className="self-center text-sm text-stone-600 hover:underline">{t("admin.blog.view")}</Link>
                      <Link href={`/admin/blog/${p.id}`} className="self-center text-sm text-emerald-700 hover:underline">{t("common.edit")}</Link>
                      <ConfirmForm
                        action={togglePublishBlogPost}
                        fields={{ id: p.id, publish: String(!p.published) }}
                        label={p.published ? t("admin.blog.unpublish") : t("admin.blog.publish")}
                      />
                      <ConfirmForm
                        action={deleteBlogPost}
                        fields={{ id: p.id }}
                        confirm={t("admin.blog.confirmDelete", { title: v.title })}
                        label={t("common.delete")}
                        variant="danger"
                      />
                    </span>
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}
