import type { Metadata } from "next";
import Link from "@/components/local-link";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, Table, Td } from "@/components/ui";
import { requireDoctor } from "@/lib/auth";
import { localized, reviewState, REVIEW_TONE, type BlogPost } from "@/lib/blog";
import { getI18n } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t("doctor.blog.title") };
}

/** A verified doctor's own articles and where each one stands. */
export default async function DoctorBlogPage() {
  const { supabase, user, profile } = await requireDoctor();
  const { t, f, locale } = await getI18n();
  const { data } = await supabase
    .from("blog_posts")
    .select("id, slug, title_en, title_bn, summary_en, summary_bn, body_en, body_bn, published, published_at, created_at, updated_at, review_status, review_note, submitted_at")
    .eq("submitted_by", user.id)
    .order("updated_at", { ascending: false });
  const posts = (data ?? []) as BlogPost[];

  return (
    <>
      <PageHeader
        title={t("doctor.blog.title")}
        description={t("doctor.blog.desc")}
        action={profile.doctor_verified ? <ButtonLink href="/doctor/blog/new">{t("doctor.blog.new")}</ButtonLink> : undefined}
      />
      {!profile.doctor_verified && (
        <p role="status" className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t("doctor.blog.notVerified")}{" "}
          <Link href="/doctor/profile" className="font-medium underline">{t("menu.profile")}</Link>
        </p>
      )}
      <Card>
        {posts.length === 0 ? (
          <EmptyState title={t("doctor.blog.empty")}>{t("doctor.blog.emptyHint")}</EmptyState>
        ) : (
          <Table head={[t("admin.blog.colTitle"), t("admin.blog.colStatus"), t("admin.blog.colDate")]}>
            {posts.map((p) => {
              const state = reviewState(p);
              return (
                <tr key={p.id} data-testid="doctor-post">
                  <Td>
                    {state === "published" ? (
                      <Link href={`/blog/${p.slug}`} className="font-medium text-emerald-700 hover:underline">{localized(p, locale).title}</Link>
                    ) : (
                      <Link href={`/doctor/blog/${p.id}`} className="font-medium text-emerald-700 hover:underline">{localized(p, locale).title}</Link>
                    )}
                    {state === "rejected" && p.review_note && (
                      <span className="mt-1 block whitespace-pre-line text-xs text-amber-800">{p.review_note}</span>
                    )}
                  </Td>
                  <Td>
                    <Badge tone={REVIEW_TONE[state]}>{t(`doctor.blog.state.${state}`)}</Badge>
                  </Td>
                  <Td>{f.date(p.published_at ?? p.submitted_at ?? p.updated_at)}</Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}
