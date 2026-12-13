import { mutation, query } from "./_generated/server";
import { paginationOptsValidator } from "convex/server";
import { v, ConvexError } from "convex/values";
import { getCurrentUserOrThrow, requireStaff } from "./authz";

export const list = query({
  args: {
    category: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (args.category) {
      return ctx.db.query("libraryBooks")
        .withIndex("category", (idx) => idx.eq("category", args.category!))
        .order("desc")
        .take(50);
    }
    return ctx.db.query("libraryBooks").order("desc").take(50);
  },
});

// Paginated sibling of `list` (which stays take(50)-capped for backward
// compatibility with other web callers and mobile). Summaries only — no
// downloads — enough for the sitemap prerender (which needs just `_id`) and
// catalog cards, at a fraction of the page payload. `description` is kept
// because the web BooksCatalog card renders it and its client-side search
// matches on it. `fileUrl` is kept because the mobile library screen renders
// its Download button conditionally on it (and opens it); mobile does not
// consume `downloads`.
export const listPage = query({
  args: {
    category: v.optional(v.string()),
    paginationOpts: paginationOptsValidator,
  },
  handler: async (ctx, args) => {
    const base = args.category
      ? ctx.db.query("libraryBooks").withIndex("category", (idx) => idx.eq("category", args.category!))
      : ctx.db.query("libraryBooks");
    const result = await base.order("desc").paginate(args.paginationOpts);
    return {
      ...result,
      page: result.page.map((b) => ({
        _id: b._id,
        _creationTime: b._creationTime,
        title: b.title,
        author: b.author,
        description: b.description,
        category: b.category,
        language: b.language,
        format: b.format,
        fileUrl: b.fileUrl,
        coverUrl: b.coverUrl,
        pages: b.pages,
        featured: b.featured,
        premium: b.premium,
        updatedAt: b.updatedAt,
      })),
    };
  },
});

export const getById = query({
  args: { id: v.id("libraryBooks") },
  handler: async (ctx, args) => ctx.db.get(args.id),
});

export const create = mutation({
  args: {
    title: v.string(),
    author: v.string(),
    description: v.string(),
    category: v.string(),
    language: v.string(),
    format: v.string(),
    fileUrl: v.optional(v.string()),
    coverUrl: v.optional(v.string()),
    pages: v.number(),
    fileSizeMb: v.optional(v.number()),
    featured: v.boolean(),
    premium: v.boolean(),
  },
  handler: async (ctx, args) => {
    const user = await requireStaff(ctx);
    const now = Date.now();
    return ctx.db.insert("libraryBooks", {
      ...args,
      downloads: 0,
      createdBy: user._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: {
    id: v.id("libraryBooks"),
    title: v.optional(v.string()),
    author: v.optional(v.string()),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    language: v.optional(v.string()),
    format: v.optional(v.string()),
    fileUrl: v.optional(v.string()),
    coverUrl: v.optional(v.string()),
    pages: v.optional(v.number()),
    fileSizeMb: v.optional(v.number()),
    featured: v.optional(v.boolean()),
    premium: v.optional(v.boolean()),
    downloads: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const { id, ...fields } = args;
    await ctx.db.patch(id, { ...fields, updatedAt: Date.now() });
  },
});

export const remove = mutation({
  args: { id: v.id("libraryBooks") },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    await ctx.db.delete(args.id);
  },
});

export const generateUploadUrl = mutation({
  handler: async (ctx) => {
    await requireStaff(ctx);
    return ctx.storage.generateUploadUrl();
  },
});

export const saveUploadedFile = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    await requireStaff(ctx);
    const url = await ctx.storage.getUrl(args.storageId);
    if (!url) throw new ConvexError("File not found in storage");
    return { url, storageId: args.storageId };
  },
});
