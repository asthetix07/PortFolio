"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Column, Heading, Text, Input, Button, Row, Flex, Spinner, Tag } from "@once-ui-system/core";
import { fieldValue, formRow, parseList, sections, slug, type Entry, type Section } from "./forms";

const imageTypes = "image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif";

async function adminRequest(url: string, options: RequestInit) {
  const response = await fetch(url, { cache: "no-store", ...options });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Request failed. Please try again.");
  return data;
}

function EntryForm({ section, entry, onClose }: {
  section: Section;
  entry: Entry | null;
  onClose: (message?: string) => void;
}) {
  const { fields, image, imageLabel, table, name } = section;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(fields.map(({ key }) => [key, fieldValue(key, entry)]))
  );
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const existingImage = fieldValue(image, entry);
  const action = entry ? "Save changes" : table === "blogs" ? "Publish blog post" : `Add ${name}`;

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const row = formRow(section, values, entry);
      if (file) {
        const upload = await adminRequest("/api/admin-upload", { method: "POST", body: file });
        if (!upload.url) throw new Error("Image upload failed.");
        row[image] = upload.url;
      } else if (!entry) {
        row[image] = null;
      }
      if (Object.keys(row).length) {
        await adminRequest("/api/admin-content", {
          method: entry ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ table, id: entry?.id, row }),
        });
        onClose(entry ? "Changes saved." : table === "blogs" ? "Blog post published." : "Entry added.");
      } else {
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save this entry.");
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <Row fillWidth horizontal="between" vertical="center" gap="8" wrap>
        <Heading variant="heading-strong-m">{entry ? "Edit" : "Add"} {name}</Heading>
        <Button type="button" variant="secondary" size="s" disabled={saving} onClick={() => onClose()}>
          Cancel
        </Button>
      </Row>
      {fields.map(({ key, label, type, rows, optional, placeholder }) => {
        const input = {
          id: `${table}-${key}`,
          value: values[key],
          disabled: saving,
          required: !optional,
          placeholder,
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
            setValues({ ...values, [key]: event.target.value }),
        };
        return (
          <div className="custom-form-group" key={key}>
            <label className="custom-label" htmlFor={input.id}>{label}</label>
            {key === "orientation" ? (
              <select {...input} className="custom-file-input" style={{ backgroundColor: "var(--surface-color)" }}>
                <option value="horizontal">Horizontal (16:9)</option>
                <option value="vertical">Vertical (3:4)</option>
              </select>
            ) : rows ? (
              <textarea {...input} className="custom-textarea" rows={rows} />
            ) : (
              <Input {...input} type={type ?? "text"} />
            )}
            {key === "title" && table === "blogs" && (
              <Text variant="body-default-xs" onBackground="neutral-weak">
                /blog/{entry ? entry.slug : slug(values.title)}
                {entry && !entry.published && " · Draft"}
              </Text>
            )}
            {key === "title" && table === "projects" && entry && values.title !== entry.title && (
              <Text variant="body-default-xs" onBackground="neutral-weak">
                The project URL follows the title. Check any links to the previous URL.
              </Text>
            )}
            {(key === "tags" || key === "achievements") && values[key] && (
              <Row gap="8" wrap>
                {parseList(key, values[key]).map((item, index) => key === "tags"
                  ? <Tag key={index}>{item}</Tag>
                  : <Text key={index} variant="body-default-xs" onBackground="neutral-weak">• {item}</Text>)}
              </Row>
            )}
          </div>
        );
      })}
      <div className="custom-form-group">
        <label className="custom-label" htmlFor={`${table}-image`}>
          {imageLabel}{existingImage ? " (choose a file to replace)" : table !== "gallery" && " (optional)"}
        </label>
        <input id={`${table}-image`} type="file" accept={imageTypes} disabled={saving}
          required={table === "gallery" && !existingImage} className="custom-file-input"
          onChange={event => setFile(event.target.files?.[0] ?? null)} />
        {(preview || existingImage) && (
          <img src={preview || existingImage} alt={file ? "Selected image" : "Current image"}
            style={{ maxWidth: "100%", height: 200, objectFit: "contain", borderRadius: "var(--radius-m)" }} />
        )}
      </div>
      {error && <div role="alert">{error}</div>}
      <Button type="submit" disabled={saving} fillWidth>{saving ? "Saving..." : action}</Button>
    </form>
  );
}

type Page = { entries: Entry[]; nextOffset: number | null };

function ContentSection({ section, active }: { section: Section; active: boolean }) {
  // Keep unsaved form values when moving between tabs.
  const [editor, setEditor] = useState<{ entry: Entry | null } | null>(null);
  const [offsets, setOffsets] = useState([0]);
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const offset = offsets[offsets.length - 1];

  useEffect(() => {
    if (!active || editor) return;
    const controller = new AbortController();
    setError("");
    setPage(null);
    adminRequest(`/api/admin-content?table=${section.table}&offset=${offset}`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setPage(data); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [active, editor, section, offsets, offset]);

  if (editor) {
    return (
      <EntryForm section={section} entry={editor.entry} onClose={success => {
        setMessage(success ?? "");
        if (success && !editor.entry) setOffsets([0]);
        setEditor(null);
      }} />
    );
  }

  return (
    <Column gap="m" fillWidth>
      <Row fillWidth horizontal="between" vertical="center" wrap gap="8">
        <Heading variant="heading-strong-m">{section.tab}</Heading>
        <Button size="s" onClick={() => setEditor({ entry: null })}>Add {section.name}</Button>
      </Row>
      {message && <div role="status">{message}</div>}
      {error ? (
        <Row gap="12" vertical="center" wrap>
          <div role="alert">{error}</div>
          <Button size="s" variant="secondary" onClick={() => setOffsets([...offsets])}>Retry</Button>
        </Row>
      ) : !page ? <Spinner /> : (
        <>
          {!page.entries.length && <Text onBackground="neutral-weak">No entries yet.</Text>}
          {page.entries.map(entry => {
            const title = entry.title || entry.company || entry.alt || "Untitled";
            const detail = section.table === "blogs" ? `${entry.published ? "Published" : "Draft"} · /blog/${entry.slug}`
              : section.table === "work_experiences" ? `${entry.role} · ${entry.timeframe}`
              : entry.orientation || (Array.isArray(entry.tags) ? entry.tags.join(", ") : "");
            const image = fieldValue(section.image, entry);
            return (
              <Row key={entry.id} fillWidth vertical="center" gap="12" paddingY="12" borderTop="neutral-alpha-weak">
                {image && <img src={image} alt="" loading="lazy" width={52} height={52}
                  style={{ borderRadius: "var(--radius-m)", objectFit: "cover" }} />}
                <Column gap="4" style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                  <Text variant="body-strong-m">{title}</Text>
                  {detail && <Text variant="body-default-xs" onBackground="neutral-weak">{detail}</Text>}
                </Column>
                <Button size="s" variant="secondary" aria-label={`Edit ${title}`} onClick={() => setEditor({ entry })}>
                  Edit
                </Button>
              </Row>
            );
          })}
          {(offset > 0 || page.nextOffset !== null) && (
            <Row horizontal="between" vertical="center">
              <Button size="s" variant="secondary" disabled={!offset} onClick={() => setOffsets(offsets.slice(0, -1))}>
                Previous
              </Button>
              <Text>Page {offsets.length}</Text>
              <Button size="s" variant="secondary" disabled={page.nextOffset === null}
                onClick={() => setOffsets([...offsets, page.nextOffset!])}>Next</Button>
            </Row>
          )}
        </>
      )}
    </Column>
  );
}

export default function AdminDashboard() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [activeTab, setActiveTab] = useState(sections[0].table);

  useEffect(() => {
    fetch("/api/admin-verify", { cache: "no-store" })
      .then(res => res.ok ? setAuthorized(true) : router.replace("/admin"))
      .catch(() => router.replace("/admin"));
  }, [router]);

  async function handleLogout() {
    await fetch("/api/admin-logout", { method: "POST" });
    router.replace("/admin");
  }

  if (!authorized) return <Flex fillWidth paddingY="128" horizontal="center"><Spinner /></Flex>;

  return (
    <Column fillWidth maxWidth="m" padding="xl" gap="l">
      <Row fillWidth horizontal="between" vertical="center">
        <Heading variant="heading-strong-xl">Admin Dashboard</Heading>
        <Button onClick={handleLogout} variant="secondary" size="s">Logout</Button>
      </Row>
      <Row gap="8" wrap>
        {sections.map(({ table, tab }) => (
          <Button key={table} onClick={() => setActiveTab(table)} aria-pressed={activeTab === table}
            variant={activeTab === table ? "primary" : "secondary"}>{tab}</Button>
        ))}
      </Row>
      <Column background="surface" border="neutral-alpha-weak" radius="l" padding="l" fillWidth shadow="l">
        {sections.map(section => (
          <div key={section.table} hidden={activeTab !== section.table}>
            <ContentSection section={section} active={activeTab === section.table} />
          </div>
        ))}
      </Column>
    </Column>
  );
}
