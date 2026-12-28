import { mockDbStore } from './mockDb';

export async function uploadAdminImage(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('Choose a JPEG, PNG or WebP image under 5 MB.');
  }
  const base = import.meta.env.VITE_API_BASE_URL || '/api/v1';
  const token = mockDbStore.loadSession()?.token;
  const response = await fetch(`${base}/admin/media`, {
    method: 'POST',
    headers: { 'Content-Type': file.type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: file,
  });
  if (!response.ok) throw new Error('Image upload failed. Check your permissions and try again.');
  const result = await response.json() as { url: string };
  return new URL(result.url, new URL(base, window.location.origin).origin).href;
}
