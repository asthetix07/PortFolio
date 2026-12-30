export type Field = {
  key: string;
  label: string;
  type?: "text" | "url" | "number";
  placeholder?: string;
  optional?: boolean;
  rows?: number;
};

export type Section = {
  table: "blogs" | "projects" | "work_experiences" | "technical_skills" | "gallery";
  name: string;
  tab: string;
  image: "cover_url" | "image_url" | "src";
  imageLabel: string;
  fields: Field[];
};

export type Entry = {
  id: string | number;
  [key: string]: string | number | boolean | string[] | null;
};

const sortOrder: Field = {
  key: "sort_order", label: "Sort order (lower appears first)", type: "number", optional: true,
};

export const sections: Section[] = [
  {
    table: "blogs", name: "blog post", tab: "Blog posts", image: "cover_url", imageLabel: "Cover image",
    fields: [
      { key: "title", label: "Blog title", placeholder: "How I built my portfolio" },
      { key: "description", label: "Short description", placeholder: "One sentence shown on the blog card" },
      { key: "content", label: "Blog content (Markdown)", rows: 12, placeholder: "Write your post here..." },
    ],
  },
  {
    table: "projects", name: "project", tab: "Projects", image: "image_url", imageLabel: "Project screenshot",
    fields: [
      { key: "title", label: "Project title", placeholder: "My portfolio website" },
      { key: "description", label: "Description", rows: 4, placeholder: "What does the project do?" },
      { key: "tags", label: "Tech tags (comma separated)", optional: true, placeholder: "React, TypeScript, Supabase" },
      { key: "github_url", label: "GitHub URL (optional)", type: "url", optional: true, placeholder: "https://github.com/you/project" },
      { key: "live_url", label: "Live URL (optional)", type: "url", optional: true, placeholder: "https://example.com" },
    ],
  },
  {
    table: "work_experiences", name: "work experience", tab: "Work experience", image: "image_url", imageLabel: "Company or role image",
    fields: [
      { key: "company", label: "Company name" },
      { key: "role", label: "Role or job title" },
      { key: "timeframe", label: "Timeframe", placeholder: "2022 – Present" },
      { key: "achievements", label: "Key achievements (one per line)", rows: 6 },
      sortOrder,
    ],
  },
  {
    table: "technical_skills", name: "technical skill", tab: "Technical skills", image: "image_url", imageLabel: "Skill image",
    fields: [
      { key: "title", label: "Skill title", placeholder: "React" },
      { key: "description", label: "Description (optional)", rows: 3, optional: true },
      { key: "tags", label: "Related technologies (comma separated)", optional: true, placeholder: "JavaScript, TypeScript, Node.js" },
      sortOrder,
    ],
  },
  {
    table: "gallery", name: "gallery image", tab: "Gallery", image: "src", imageLabel: "Gallery image",
    fields: [
      { key: "alt", label: "Alt text", placeholder: "Describe the image" },
      { key: "orientation", label: "Orientation" },
    ],
  },
];

export function fieldValue(key: string, entry: Entry | null) {
  const value = entry?.[key];
  if (Array.isArray(value)) return value.join(key === "tags" ? ", " : "\n");
  if (value != null) return String(value);
  if (key === "sort_order") return "0";
  if (key === "orientation") return "horizontal";
  return "";
}

export function slug(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export function parseList(key: string, value: string) {
  return value.split(key === "tags" ? "," : "\n").map(item => item.trim()).filter(Boolean);
}

export function formRow(section: Section, values: Record<string, string>, entry: Entry | null) {
  const row: Record<string, unknown> = {};
  for (const { key, type } of section.fields) {
    const value = values[key];
    if (entry && value === fieldValue(key, entry)) continue;
    if (key === "tags" || key === "achievements") row[key] = parseList(key, value);
    else if (type === "number") row[key] = Number(value);
    else row[key] = value || null;
  }
  if (!entry && section.table === "blogs") {
    row.slug = slug(values.title);
    row.published = true;
  }
  return row;
}
