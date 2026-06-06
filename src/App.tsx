import {
  Check,
  Clipboard,
  Download,
  FilePlus2,
  FolderPlus,
  ListRestart,
  Search,
  Settings2,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { ChangeEvent, DragEvent, useMemo, useRef, useState } from "react";

type SourceType = "files" | "folder" | "drop";

type MergeFile = {
  id: string;
  name: string;
  relativePath: string;
  size: number;
  type: string;
  content: string;
};

type SourceItem = {
  id: string;
  name: string;
  type: SourceType;
  files: MergeFile[];
  enabled: boolean;
  skippedCount: number;
};

type SortMode = "name" | "path" | "size";

const TEXT_EXTENSIONS = new Set([
  "txt",
  "md",
  "csv",
  "json",
  "xml",
  "html",
  "css",
  "scss",
  "js",
  "jsx",
  "ts",
  "tsx",
  "py",
  "java",
  "cs",
  "cpp",
  "c",
  "h",
  "hpp",
  "rs",
  "go",
  "php",
  "rb",
  "sql",
  "yaml",
  "yml",
  "ini",
  "log",
  "sma",
  "inc",
]);

const MAX_FILE_BYTES = 5 * 1024 * 1024;

const formatBytes = (bytes: number) => {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
};

const getExtension = (name: string) => {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
};

const isProbablyText = (file: File) => {
  if (file.type.startsWith("text/")) return true;
  return TEXT_EXTENSIONS.has(getExtension(file.name));
};

const readFiles = async (files: FileList | File[]) => {
  const allIncoming = Array.from(files);
  const incoming = allIncoming.filter((file) => isProbablyText(file) && file.size <= MAX_FILE_BYTES);
  const loaded = await Promise.all(
    incoming.map(async (file) => {
      const relativePath = file.webkitRelativePath || file.name;
      return {
        id: crypto.randomUUID(),
        name: file.name,
        relativePath,
        size: file.size,
        type: file.type || "text/plain",
        content: await file.text(),
      };
    }),
  );

  return {
    loaded,
    skippedCount: allIncoming.length - loaded.length,
  };
};

const sourceLabel: Record<SourceType, string> = {
  files: "Dosyalar",
  folder: "Klasör",
  drop: "Sürükle",
};

export function App() {
  const [sources, setSources] = useState<SourceItem[]>([]);
  const [query, setQuery] = useState("");
  const [extensionFilter, setExtensionFilter] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>("path");
  const [includeHeaders, setIncludeHeaders] = useState(true);
  const [includeMetadata, setIncludeMetadata] = useState(false);
  const [includeSeparator, setIncludeSeparator] = useState(true);
  const [copied, setCopied] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const addSource = async (files: FileList | File[], type: SourceType, fallbackName: string) => {
    const { loaded, skippedCount } = await readFiles(files);
    if (loaded.length === 0) return;

    const folderName =
      type === "folder"
        ? loaded[0].relativePath.split(/[\\/]/).filter(Boolean)[0] || fallbackName
        : fallbackName;

    setSources((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        name: folderName,
        type,
        files: loaded,
        enabled: true,
        skippedCount,
      },
    ]);
  };

  const handleFileInput = async (event: ChangeEvent<HTMLInputElement>, type: SourceType) => {
    const files = event.currentTarget.files;
    if (files) {
      await addSource(files, type, type === "folder" ? "Seçilen klasör" : "Seçilen dosyalar");
      event.currentTarget.value = "";
    }
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files.length > 0) {
      await addSource(event.dataTransfer.files, "drop", "Sürüklenen dosyalar");
    }
  };

  const allFiles = useMemo(() => {
    const extensions = extensionFilter
      .split(",")
      .map((item) => item.trim().replace(/^\./, "").toLowerCase())
      .filter(Boolean);

    const visible = sources
      .filter((source) => source.enabled)
      .flatMap((source) =>
        source.files.map((file) => ({
          ...file,
          sourceName: source.name,
        })),
      )
      .filter((file) => {
        const normalizedQuery = query.trim().toLowerCase();
        const matchesQuery =
          !normalizedQuery ||
          file.name.toLowerCase().includes(normalizedQuery) ||
          file.relativePath.toLowerCase().includes(normalizedQuery) ||
          file.content.toLowerCase().includes(normalizedQuery);
        const matchesExtension =
          extensions.length === 0 || extensions.includes(getExtension(file.name));
        return matchesQuery && matchesExtension;
      });

    return [...visible].sort((a, b) => {
      if (sortMode === "size") return b.size - a.size;
      if (sortMode === "name") return a.name.localeCompare(b.name, "tr");
      return a.relativePath.localeCompare(b.relativePath, "tr");
    });
  }, [extensionFilter, query, sortMode, sources]);

  const mergedText = useMemo(() => {
    return allFiles
      .map((file, index) => {
        const parts = [];
        if (includeSeparator && index > 0) parts.push("\n\n---\n");

        if (includeHeaders) {
          const header = [`# ${file.relativePath}`];
          if (includeMetadata) {
            header.push(`Kaynak: ${file.sourceName}`, `Boyut: ${formatBytes(file.size)}`);
          }
          header.push("");
          parts.push(header.join("\n"));
        }

        parts.push(file.content.trimEnd());
        return parts.join("\n");
      })
      .join("\n");
  }, [allFiles, includeHeaders, includeMetadata, includeSeparator]);

  const stats = useMemo(() => {
    const totalSize = allFiles.reduce((sum, file) => sum + file.size, 0);
    return {
      sourceCount: sources.length,
      fileCount: allFiles.length,
      totalSize,
      outputLength: mergedText.length,
      skippedCount: sources.reduce((sum, source) => sum + source.skippedCount, 0),
    };
  }, [allFiles, mergedText.length, sources.length]);

  const copyOutput = async () => {
    if (!mergedText) return;
    await navigator.clipboard.writeText(mergedText);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const downloadOutput = () => {
    if (!mergedText) return;
    const blob = new Blob([mergedText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "birlesik-dosya-icerikleri.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  const toggleSource = (id: string) => {
    setSources((current) =>
      current.map((source) =>
        source.id === id ? { ...source, enabled: !source.enabled } : source,
      ),
    );
  };

  const removeSource = (id: string) => {
    setSources((current) => current.filter((source) => source.id !== id));
  };

  return (
    <main
      className={`app-shell ${isDragging ? "is-dragging" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      <input
        ref={fileInputRef}
        className="hidden-input"
        type="file"
        multiple
        onChange={(event) => handleFileInput(event, "files")}
      />
      <input
        ref={folderInputRef}
        className="hidden-input"
        type="file"
        multiple
        webkitdirectory=""
        directory=""
        onChange={(event) => handleFileInput(event, "folder")}
      />

      <section className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Sparkles size={20} />
          </div>
          <div>
            <h1>Çoklu Klasör Dosya Birleştirici</h1>
            <p>Metin tabanlı dosya içeriklerini tek çıktıda düzenli biçimde topla.</p>
          </div>
        </div>

        <div className="actions">
          <button className="button secondary" onClick={() => fileInputRef.current?.click()}>
            <FilePlus2 size={18} />
            Dosya Ekle
          </button>
          <button className="button secondary" onClick={() => folderInputRef.current?.click()}>
            <FolderPlus size={18} />
            Klasör Ekle
          </button>
          <button className="button ghost" onClick={() => setSources([])} disabled={!sources.length}>
            <ListRestart size={18} />
            Listeyi Sil
          </button>
          <button className="button primary" onClick={copyOutput} disabled={!mergedText}>
            {copied ? <Check size={18} /> : <Clipboard size={18} />}
            {copied ? "Kopyalandı" : "Kopyala"}
          </button>
          <button className="icon-button" onClick={downloadOutput} disabled={!mergedText} title="TXT indir">
            <Download size={19} />
          </button>
        </div>
      </section>

      <section className="stats-row">
        <div>
          <span>{stats.sourceCount}</span>
          Kaynak
        </div>
        <div>
          <span>{stats.fileCount}</span>
          Dosya
        </div>
        <div>
          <span>{formatBytes(stats.totalSize)}</span>
          Okunan veri
        </div>
        <div>
          <span>{stats.outputLength.toLocaleString("tr-TR")}</span>
          Karakter çıktı
        </div>
      </section>

      <section className="workspace">
        <aside className="source-panel">
          <div className="panel-heading">
            <h2>Kaynaklar</h2>
            <span>{sources.length} liste</span>
          </div>

          <div className="drop-zone" onClick={() => folderInputRef.current?.click()}>
            <UploadCloud size={28} />
            <strong>Sürükle bırak veya klasör seç</strong>
            <span>TXT, kod, markdown, JSON, CSV ve benzeri metin dosyaları alınır.</span>
          </div>

          <div className="source-list">
            {sources.length === 0 ? (
              <div className="empty-state">
                <p>Henüz kaynak eklenmedi.</p>
              </div>
            ) : (
              sources.map((source) => (
                <article className={`source-item ${source.enabled ? "" : "disabled"}`} key={source.id}>
                  <label className="source-check">
                    <input
                      type="checkbox"
                      checked={source.enabled}
                      onChange={() => toggleSource(source.id)}
                    />
                    <span>
                      <strong>{source.name}</strong>
                      <small>
                        {sourceLabel[source.type]} · {source.files.length} dosya ·{" "}
                        {formatBytes(source.files.reduce((sum, file) => sum + file.size, 0))}
                        {source.skippedCount > 0 ? ` · ${source.skippedCount} atlandı` : ""}
                      </small>
                    </span>
                  </label>
                  <button className="icon-button subtle" onClick={() => removeSource(source.id)} title="Kaynağı kaldır">
                    <Trash2 size={16} />
                  </button>
                </article>
              ))
            )}
          </div>
        </aside>

        <section className="output-panel">
          <div className="tools-panel">
            <label className="search-box">
              <Search size={18} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Çıktıya dahil edilecekleri filtrele"
              />
            </label>

            <label className="compact-input">
              <span>Uzantı</span>
              <input
                value={extensionFilter}
                onChange={(event) => setExtensionFilter(event.target.value)}
                placeholder="ts,tsx,md"
              />
            </label>

            <label className="compact-input">
              <span>Sıralama</span>
              <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)}>
                <option value="path">Yol</option>
                <option value="name">Ad</option>
                <option value="size">Boyut</option>
              </select>
            </label>

            <label className="toggle">
              <input
                type="checkbox"
                checked={includeHeaders}
                onChange={(event) => setIncludeHeaders(event.target.checked)}
              />
              Başlık
            </label>

            <label className="toggle">
              <input
                type="checkbox"
                checked={includeMetadata}
                onChange={(event) => setIncludeMetadata(event.target.checked)}
                disabled={!includeHeaders}
              />
              Kaynak/Boyut
            </label>

            <label className="toggle">
              <input
                type="checkbox"
                checked={includeSeparator}
                onChange={(event) => setIncludeSeparator(event.target.checked)}
              />
              Ayraç
            </label>
          </div>

          <div className="preview-head">
            <div>
              <Settings2 size={18} />
              <h2>Birleştirilmiş Çıktı</h2>
            </div>
            <span>{allFiles.length} dosya dahil</span>
          </div>

          <textarea
            className="output"
            value={mergedText}
            readOnly
            spellCheck={false}
            placeholder="Dosya veya klasör eklediğinde çıktı burada oluşacak."
          />
        </section>
      </section>

      <div className="drag-overlay">
        <UploadCloud size={42} />
        <strong>Dosyaları buraya bırak</strong>
      </div>
    </main>
  );
}
