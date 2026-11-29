import { useState } from "react";
import { useParams, useSearchParams, Link } from "@/lib/router-compat";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { BlogPostCard } from "@/components/blog/BlogPostCard";
import { BlogPagination } from "@/components/blog/BlogPagination";
import { parseBlogPage } from "@/components/blog/blogPage";
import { BlogSidebar } from "@/components/blog/BlogSidebar";
import { usePublicPosts, usePublicCategory } from "@/hooks/usePublicBlog";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { ArrowLeft, FileText } from "lucide-react";
import { siteOrigin } from "@/config/site";

export default function BlogCategory() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = parseBlogPage(searchParams.get("page"));

  const {
    data: category,
    isPending: loadingCategory,
    error,
  } = usePublicCategory(slug || "");
  const { data, isLoading } = usePublicPosts({ page, categorySlug: slug });

  const handlePageChange = (newPage: number) => {
    setSearchParams({ page: newPage.toString() });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  if (loadingCategory) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1">
          <div className="container max-w-6xl mx-auto px-4 py-12">
            <Skeleton className="h-8 w-48 mb-4" />
            <Skeleton className="h-4 w-64" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!category && error) throw error;

  if (!category) {
    return (
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-foreground mb-4">
              Category not found
            </h1>
            <p className="text-muted-foreground mb-6">
              The category you're looking for doesn't exist.
            </p>
            <Button asChild>
              <Link to="/blog">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Blog
              </Link>
            </Button>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <>
      <div className="min-h-screen flex flex-col bg-background">
        <Header />
        <main className="flex-1">
          <div className="container max-w-6xl mx-auto px-4 py-12">
            <Link
              to="/blog"
              className="inline-flex items-center text-sm text-muted-foreground hover:text-primary mb-6 transition-colors"
            >
              <ArrowLeft className="h-4 w-4 mr-1" />
              Back to Blog
            </Link>

            <header className="mb-10">
              <h1 className="text-3xl font-bold text-foreground mb-2">
                {category.name}
              </h1>
              {category.description && (
                <p className="text-muted-foreground">{category.description}</p>
              )}
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-10">
              <div className="lg:col-span-3">
                {isLoading ? (
                  <div className="grid gap-6 md:grid-cols-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="space-y-3">
                        <Skeleton className="aspect-[16/9] w-full rounded-lg" />
                        <Skeleton className="h-6 w-3/4" />
                        <Skeleton className="h-4 w-full" />
                      </div>
                    ))}
                  </div>
                ) : data?.posts && data.posts.length > 0 ? (
                  <>
                    <div className="grid gap-6 md:grid-cols-2">
                      {data.posts.map((post) => (
                        <BlogPostCard key={post.id} post={post} />
                      ))}
                    </div>
                  </>
                ) : data && data.totalPages > 0 ? (
                  // A page past the last one (an old link, a hand-edited address).
                  <div className="text-center py-16">
                    <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <h2 className="text-xl font-semibold text-foreground mb-2">
                      There is no page {page}
                    </h2>
                    <Button
                      variant="outline"
                      onClick={() => handlePageChange(1)}
                    >
                      Go to the first page
                    </Button>
                  </div>
                ) : (
                  <div className="text-center py-16">
                    <FileText className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                    <h2 className="text-xl font-semibold text-foreground mb-2">
                      No posts in this category
                    </h2>
                    <p className="text-muted-foreground">
                      Check back soon for new content.
                    </p>
                  </div>
                )}
                {data && data.totalPages > 1 && (
                  <div className="mt-10">
                    <BlogPagination
                      currentPage={Math.min(page, data.totalPages)}
                      totalPages={data.totalPages}
                      onPageChange={handlePageChange}
                    />
                  </div>
                )}
              </div>

              <div className="lg:col-span-1">
                <BlogSidebar />
              </div>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    </>
  );
}
