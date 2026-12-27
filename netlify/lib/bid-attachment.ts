// The signed-in portal creates this document on the server. The browser cannot
// supply either the document or its destination URL to the delivery function.
const maxBytes = 3 * 1024 * 1024;
export const maxEncodedBid = 4 * Math.ceil(maxBytes / 3);
type Bid = { name: string; file: Blob };

export function readBid(value: unknown, reference: string): Bid | null {
  if (!value || typeof value !== 'object' || Object.keys(value).length !== 2 ||
      !('name' in value) || !('base64' in value)) return null;
  const {name, base64} = value;
  if (typeof name !== 'string' || name !== 'Rangel-Bid-' + reference + '.pdf' ||
      typeof base64 !== 'string' || !base64 || base64.length > maxEncodedBid ||
      base64.length % 4 !== 0) return null;
  const bytes = Buffer.from(base64, 'base64');
  // Buffer tolerates non-base64 characters and missing padding by default.
  if (bytes.length > maxBytes || bytes.toString('base64') !== base64) return null;
  const data = bytes.toString('latin1');
  const end = /startxref\s+(\d{1,10})\s+%%EOF\s*$/.exec(data);
  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(data) || !end ||
      !/^(?:xref\s|\d+\s+\d+\s+obj\b)/.test(data.slice(Number(end[1]))) ||
      /(?:<<|\s)\/(?:OpenAction|JavaScript|JS|Launch|EmbeddedFile|RichMedia|AA|Encrypt)\b/.test(data)) return null;
  return {name, file: new Blob([bytes], {type: 'application/pdf'})};
}

// Use only the provider's secure upload receipt for this one file. No legacy
// permanent URLs, client-supplied links, or redirects are accepted.
export async function uploadBid(key: string, contact: string, bid: Bid): Promise<string | null> {
  const form = new FormData();
  form.append('contactId', contact);
  form.append('isSecureAttachment', 'true');
  form.append('fileAttachment', bid.file, bid.name);
  const response = await fetch('https://services.leadconnectorhq.com/conversations/messages/upload', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8500),
    headers: {Authorization: 'Bearer ' + key, Accept: 'application/json', Version: '2021-07-28'},
    body: form,
  });
  if (!response.ok) return null;
  const {uploadedFiles, uploadedFileDetails} = await response.json();
  if (!Array.isArray(uploadedFileDetails) || uploadedFileDetails.length !== 1 ||
      !uploadedFiles || Object.keys(uploadedFiles).length !== 1) return null;
  const file = uploadedFileDetails[0];
  if (file?.name !== bid.name || typeof file.url !== 'string' ||
      !/^https:\/\/services\.leadconnectorhq\.com\/files\/d\/[A-Za-z0-9_-]+$/.test(file.url) ||
      uploadedFiles[bid.name] !== file.url ||
      (file.size !== undefined && file.size !== bid.file.size)) return null;
  return file.url;
}
