import React, { useRef, useState } from "react";
import { Image as ImageIcon, RotateCcw, Upload, X } from "lucide-react";

export interface WallpaperSettings {
  url: string | null;
  blur: number; // px applied to the wallpaper image itself (0..18)
  dim: number; // overlay opacity percentage (0..65)
}

export const DEFAULT_WALLPAPER_SETTINGS: WallpaperSettings = {
  url: null,
  blur: 0,
  dim: 22,
};

interface WallpaperModalProps {
  open: boolean;
  settings: WallpaperSettings;
  onChange: (next: WallpaperSettings) => void;
  onClose: () => void;
}

function compressImageToDataUrl(file: File, maxDimension = 1600, quality = 0.8): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          const ratio = Math.min(maxDimension / width, maxDimension / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error("Canvas not available"));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        URL.revokeObjectURL(objectUrl);
        resolve(dataUrl);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read image file"));
    };
    img.src = objectUrl;
  });
}

export const WallpaperModal: React.FC<WallpaperModalProps> = ({
  open,
  settings,
  onChange,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  if (!open) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose an image file.");
      return;
    }

    setError(null);
    setIsProcessing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      onChange({ ...settings, url: dataUrl });
    } catch {
      setError("Could not process that image. Try another file.");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        setError("Enter a valid http:// or https:// image URL.");
        return;
      }
      setError(null);
      onChange({ ...settings, url: parsed.toString() });
      setUrlInput("");
    } catch {
      setError("Enter a valid image URL.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallpaper-modal-title"
    >
      <div
        className="absolute inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-md"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative w-full max-w-md glass-modal rounded-3xl p-6 animate-fade-up space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="wallpaper-modal-title"
              className="font-serif-editorial text-xl font-semibold text-ink"
            >
              Wallpaper
            </h2>
            <p className="text-xs text-ink-muted mt-1 leading-relaxed">
              Browsers don&rsquo;t share your wallpaper with websites for privacy. By default, Goat
              Search follows your browser&rsquo;s theme color—or upload your wallpaper below.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close wallpaper settings"
            className="p-2 -mr-1 -mt-1 rounded-full text-ink-subtle hover:text-ink hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Preview + Upload */}
        <div className="space-y-3">
          <div className="relative h-28 w-full rounded-2xl overflow-hidden border border-line bg-surface flex items-center justify-center">
            {settings.url ? (
              <img
                src={settings.url}
                alt="Selected wallpaper preview"
                className="w-full h-full object-cover"
                style={{
                  filter: settings.blur > 0 ? `blur(${Math.min(settings.blur, 12)}px)` : undefined,
                  transform: settings.blur > 0 ? "scale(1.06)" : undefined,
                }}
              />
            ) : (
              <div className="flex flex-col items-center gap-1.5 text-ink-subtle px-4 text-center">
                <ImageIcon className="w-6 h-6 text-accent" strokeWidth={1.6} />
                <span className="text-xs">Following browser theme color</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={isProcessing}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-accent-ink hover:bg-accent-hover text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isProcessing ? "Loading image…" : "Choose from device"}</span>
            </button>
            {settings.url && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  onChange({ ...DEFAULT_WALLPAPER_SETTINGS });
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl glass-button text-xs font-medium text-ink cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Optional Image URL */}
        <form onSubmit={handleUrlSubmit} className="space-y-2">
          <label htmlFor="wallpaper-url-input" className="text-xs font-medium text-ink-muted block">
            Or paste an image URL
          </label>
          <div className="flex items-center gap-2 glass-input rounded-xl pl-3 pr-1.5 py-1">
            <input
              id="wallpaper-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://…"
              className="flex-1 min-w-0 bg-transparent text-sm text-ink placeholder:text-ink-subtle focus:outline-none py-1"
            />
            <button
              type="submit"
              disabled={!urlInput.trim()}
              className="px-3 py-1.5 rounded-lg bg-accent-soft text-accent hover:bg-accent hover:text-accent-ink text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              Apply
            </button>
          </div>
        </form>

        {/* Fine-tune glass clarity when wallpaper is active */}
        {settings.url && (
          <div className="space-y-3 pt-2 border-t border-line">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <label htmlFor="wallpaper-blur">Background blur</label>
                <span className="tabular-nums text-ink-subtle">{settings.blur}px</span>
              </div>
              <input
                id="wallpaper-blur"
                type="range"
                min={0}
                max={18}
                step={1}
                value={settings.blur}
                onChange={(e) => onChange({ ...settings, blur: Number(e.target.value) })}
                className="w-full accent-accent cursor-pointer"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-ink-muted">
                <label htmlFor="wallpaper-dim">Tint for readability</label>
                <span className="tabular-nums text-ink-subtle">{settings.dim}%</span>
              </div>
              <input
                id="wallpaper-dim"
                type="range"
                min={0}
                max={65}
                step={1}
                value={settings.dim}
                onChange={(e) => onChange({ ...settings, dim: Number(e.target.value) })}
                className="w-full accent-accent cursor-pointer"
              />
            </div>
          </div>
        )}

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </div>
  );
};
