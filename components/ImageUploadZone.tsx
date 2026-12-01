'use client';

import { getAccessToken } from '@/lib/supabase/client';
import React, { useState, useRef, DragEvent, ChangeEvent } from 'react';
import { UploadCloud, AlertCircle, RefreshCw, X, Link2 } from 'lucide-react';

interface ImageUploadZoneProps {
  label: string;
  recommendedText?: string;
  currentImageUrl?: string;
  onUploadComplete: (url: string) => void;
  folder?: string;
  /** The club this image belongs to; leave out only while creating a new club */
  clubId?: string;
  aspectRatio?: '1:1' | '16:9' | 'free';
  maxSizeBytes?: number; // Default 5MB
  /** Longest side after compression; defaults to 1200 for 16:9 images and 500 otherwise (logos) */
  maxDimension?: number;
}

/** Any pixel that isn't fully solid. Unreadable pixels count as solid, so the upload still works as before */
function hasTransparency(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
  try {
    const { data } = ctx.getImageData(0, 0, width, height);
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
  } catch {
    // ignore
  }
  return false;
}

const LOGO_FOLDERS = new Set(['sponsors', 'logos', 'branding', 'crests', 'tournaments']);

// Client-side optimization before upload: keeps logos lossless & crisp (up to maxDim, PNG, SVG→PNG),
// while compressing large photos to JPEG to keep uploads fast and lightweight.
const compressImage = async (file: File, maxDim: number, preserveLossless = false): Promise<File> => {
  const isSvg = file.type === 'image/svg+xml';
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const natW = img.naturalWidth || img.width || maxDim;
        const natH = img.naturalHeight || img.height || maxDim;
        let width = natW;
        let height = natH;

        if (isSvg) {
          // Rasterize vector SVG logos at full target resolution so they pass strict raster upload checks cleanly
          const scale = maxDim / Math.max(natW, natH);
          width = Math.max(1, Math.round(natW * scale));
          height = Math.max(1, Math.round(natH * scale));
        } else if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        } else if (preserveLossless && (file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/jpeg')) {
          // Already within maxDim in a crisp raster format — upload original untouched to avoid re-encoding loss
          return resolve(file);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(file);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        // Keep PNG lossless for SVGs, logo folders (avoids blurry JPEG artifacts around white-bg logo text),
        // or any image with transparency. Photos stay JPEG.
        const keepPng = isSvg || (preserveLossless && file.type !== 'image/jpeg') || (file.type !== 'image/jpeg' && hasTransparency(ctx, width, height));
        const type = keepPng ? 'image/png' : 'image/jpeg';
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve(new File([blob], file.name.replace(/\.[^/.]+$/, '') + (type === 'image/png' ? '.png' : '.jpg'), { type }));
            } else {
              resolve(file);
            }
          },
          type,
          type === 'image/jpeg' ? 0.9 : undefined
        );
      };
      img.onerror = () => resolve(file);
      img.src = e.target?.result as string;
    };
    reader.onerror = () => resolve(file);
    reader.readAsDataURL(file);
  });
};

/** Compresses an image and uploads it through /api/upload; returns its public URL. Throws a readable message on failure. */
export async function uploadImage(file: File, { folder = 'uploads', clubId, maxDimension = 1200 }: { folder?: string; clubId?: string; maxDimension?: number } = {}): Promise<string> {
  const preserveLossless = LOGO_FOLDERS.has(folder.toLowerCase());
  const fileToUpload = await compressImage(file, maxDimension, preserveLossless);

  const formData = new FormData();
  formData.append('file', fileToUpload);
  formData.append('folder', folder);
  if (clubId) formData.append('clubId', clubId);

  const token = await getAccessToken();
  const response = await fetch('/api/upload', {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: formData,
  });

  if (!response.ok) {
    const errJson = await response.json().catch(() => ({}));
    throw new Error(errJson.error || `Upload failed with status ${response.status}`);
  }

  const data = await response.json();
  if (!data.url) {
    throw new Error('Upload service did not return an asset URL');
  }
  return data.url;
}

/** Deletes the stored file behind a shop or gallery photo nothing uses any more (the server refuses one still in use).
 *  A failure only leaves an unused file behind, so it is logged rather than shown. */
export async function deleteUploadedPhoto(clubId: string, url: string, folder: 'shop' | 'gallery' = 'shop') {
  const token = await getAccessToken();
  const res = await fetch('/api/upload', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ clubId, url, folder }),
  }).catch(() => null);
  if (!res?.ok) console.warn('Photo file was not deleted:', url, res?.status);
}

export default function ImageUploadZone({
  label,
  recommendedText = 'PNG, SVG, JPG, WebP or GIF up to 5MB',
  currentImageUrl,
  onUploadComplete,
  folder = 'uploads',
  clubId,
  aspectRatio = 'free',
  maxSizeBytes = 5 * 1024 * 1024, // 5MB
  maxDimension,
}: ImageUploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>(currentImageUrl || '');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [urlInputValue, setUrlInputValue] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync internal preview if external prop changes
  React.useEffect(() => {
    if (currentImageUrl !== undefined) {
      setPreviewUrl(currentImageUrl);
      setUrlInputValue(currentImageUrl);
    }
  }, [currentImageUrl]);

  const validateFile = (file: File): string | null => {
    const validTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];
    if (!validTypes.includes(file.type)) {
      return 'Invalid file type. Please upload a PNG, SVG, JPG, WebP, or GIF file.';
    }
    if (file.size > maxSizeBytes) {
      const maxMb = Math.round(maxSizeBytes / (1024 * 1024));
      return `File exceeds maximum allowed size of ${maxMb}MB.`;
    }
    return null;
  };

  const uploadFile = async (file: File) => {
    setErrorMsg(null);
    const validationError = validateFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setUploading(true);
    setUploadProgress(20);

    try {
      setUploadProgress(50);
      const defaultMaxDim = LOGO_FOLDERS.has(folder.toLowerCase()) ? 1600 : 1200;
      const url = await uploadImage(file, { folder, clubId, maxDimension: maxDimension ?? defaultMaxDim });
      setUploadProgress(100);
      setPreviewUrl(url);
      setUrlInputValue(url);
      onUploadComplete(url);
    } catch (err: any) {
      console.error('Image upload failed:', err);
      setErrorMsg(err.message || 'Failed to upload image. Please try again.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      uploadFile(file);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      uploadFile(file);
    }
  };

  const handleRemove = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPreviewUrl('');
    setUrlInputValue('');
    onUploadComplete('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleApplyUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = urlInputValue.trim();
    if (!cleanUrl) {
      handleRemove(e as any);
      setShowUrlInput(false);
      return;
    }
    setPreviewUrl(cleanUrl);
    onUploadComplete(cleanUrl);
    setShowUrlInput(false);
    setErrorMsg(null);
  };

  const triggerSelect = () => {
    if (!uploading) {
      fileInputRef.current?.click();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerSelect();
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%', minWidth: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.25rem' }}>
        <label className="form-label" style={{ marginBottom: 0 }}>
          {label}
        </label>
        <div className="row">
          <button
            type="button"
            onClick={() => setShowUrlInput(prev => !prev)}
            style={{
              background: 'transparent',
              border: 'none',
              color: showUrlInput ? 'var(--club-ink)' : 'var(--text-muted)',
              fontSize: '0.75rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.25rem',
              padding: '0.2rem 0.4rem',
              minHeight: 32,
              borderRadius: '4px',
            }}
          >
            <Link2 size={12} />
            <span>{showUrlInput ? 'Hide URL' : 'Link URL'}</span>
          </button>
          {previewUrl && (
            <button
              type="button"
              onClick={handleRemove}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--c-red)',
                fontSize: '0.75rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.2rem 0.4rem',
                minHeight: 32,
                borderRadius: '4px',
              }}
            >
              <X size={12} />
              <span>Remove</span>
            </button>
          )}
        </div>
      </div>

      {showUrlInput && (
        <form onSubmit={handleApplyUrl} style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.25rem', minWidth: 0 }}>
          <input aria-label="Image URL"
            type="url"
            className="form-input"
            style={{ fontSize: '0.8rem', padding: '0.45rem 0.65rem', minWidth: 0, flex: 1 }}
            placeholder="https://images.unsplash.com/... or image link"
            value={urlInputValue}
            onChange={e => setUrlInputValue(e.target.value)}
          />
          <button type="submit" className="btn btn-primary btn-sm" style={{ padding: '0.45rem 0.85rem', flexShrink: 0 }}>
            Apply
          </button>
        </form>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png, image/jpeg, image/webp, image/gif, image/svg+xml"
        style={{ display: 'none' }}
        onChange={handleFileChange}
        aria-label={label}
      />

      <div
        role="button"
        tabIndex={0}
        onClick={triggerSelect}
        onKeyDown={handleKeyDown}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        style={{
          border: `2px dashed ${
            isDragging
              ? 'var(--club-primary)'
              : previewUrl
              ? 'var(--border-medium)'
              : 'var(--border-subtle)'
          }`,
          borderRadius: 'var(--radius-md)',
          background: isDragging
            ? 'rgba(var(--club-primary-rgb), 0.08)'
            : 'rgba(var(--shade-rgb), 0.25)', // a dark well on dark, a pale one on light (grey made its text hard to read)
          padding: previewUrl ? '0.75rem' : '1.5rem',
          textAlign: 'center',
          cursor: uploading ? 'wait' : 'pointer',
          transition: 'all 0.2s ease',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {previewUrl ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem 1rem' }}>
            <div
              data-theme="dark" style={{
                width: aspectRatio === '16:9' ? '120px' : '64px',
                height: '64px',
                borderRadius: '8px',
                overflow: 'hidden',
                background: 'var(--bg-surface)',
                border: '1px solid var(--border-subtle)',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <img loading="eager" decoding="async"
                src={previewUrl}
                alt={label}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: aspectRatio === '16:9' ? 'cover' : 'contain',
                }}
              />
            </div>

            <div style={{ textAlign: 'left', flex: '1 1 120px', minWidth: 0 }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                Uploaded
              </div>
              <div className="text-meta">
                Click or drag another file to replace it
              </div>
            </div>

            <div
              style={{
                padding: '0.4rem 0.6rem',
                borderRadius: '6px',
                background: 'rgba(var(--tint-rgb), 0.05)',
                color: 'var(--text-secondary)',
                fontSize: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <RefreshCw size={12} />
              <span>Change</span>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '50%',
                background: isDragging ? 'var(--club-primary)' : 'rgba(255, 255, 255, 0.05)',
                color: isDragging ? 'var(--club-primary-contrast)' : 'var(--club-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'all 0.2s ease',
              }}
            >
              {uploading ? (
                <RefreshCw size={20} className="animate-spin" />
              ) : (
                <UploadCloud size={22} />
              )}
            </div>

            <div>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                {uploading ? 'Uploading asset...' : 'Choose a file or drag it here'}
              </span>
            </div>

            <div className="text-meta">
              {recommendedText}
            </div>
          </div>
        )}

        {/* Upload progress bar */}
        {uploading && (
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              height: '3px',
              width: `${uploadProgress}%`,
              background: 'var(--club-primary)',
              transition: 'width 0.3s ease',
            }}
          />
        )}
      </div>

      {/* Error alert if any */}
      {errorMsg && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            fontSize: '0.75rem',
            color: 'var(--c-red)',
            marginTop: '0.2rem',
          }}
          role="alert"
        >
          <AlertCircle size={14} />
          <span>{errorMsg}</span>
        </div>
      )}
    </div>
  );
}
