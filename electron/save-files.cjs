const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const crypto = require('node:crypto');
const { checkDiskPath, MAX_DOCUMENT_BYTES } = require('./document-files.cjs');
const { commitFile, isPermissionError } = require('./save-metadata.cjs');

const FORMATS = new Set(['pdf', 'png', 'jpg', 'webp', 'html', 'txt', 'csv', 'svg', 'md', 'json', 'zip']);

function createSaveFiles({ chooseSavePath }) {
  const records = new Map();
  let busy = false;

  return {
    clear: () => records.clear(),
    async save(request) {
      if (busy) return { error: 'Another file is still saving.' };
      busy = true;

      try {
        if (!request || typeof request !== 'object' || !FORMATS.has(request.format)
          || typeof request.name !== 'string' || !request.name || request.name.length > 240
          || /[/\\\x00-\x1f]/.test(request.name) || !request.name.toLowerCase().endsWith('.' + request.format)
          || !(request.data instanceof Uint8Array) || (!request.data.byteLength && !['txt', 'csv', 'svg', 'md'].includes(request.format)) || request.data.byteLength > MAX_DOCUMENT_BYTES
          || request.saveAs !== undefined && typeof request.saveAs !== 'boolean'
          || request.id !== undefined && typeof request.id !== 'string') throw new Error('Invalid file save request.');
        const previous = request.id === undefined ? null : records.get(request.id);

        if (request.id !== undefined && !previous) throw new Error('This save location is no longer available.');

        if (previous && previous.format !== request.format) throw new Error('Choose Save As for another file format.');
        let file = previous?.file;
        const choosing = !previous || request.saveAs;

        if (choosing) {
          file = await chooseSavePath(request.name, request.format);

          if (!file) return { cancelled: true };

          if (!path.isAbsolute(file) || path.extname(file).toLowerCase() !== '.' + request.format) throw new Error('Use the selected file format extension.');
          checkDiskPath(file);
          file = path.join(await fsp.realpath(path.dirname(file)), path.basename(file));
        }

        const { directory, source } = await commitFile(file, request.data, {
          expectedSource: previous?.source,
          previousDirectory: previous?.directory,
          isNew: choosing,
        });

        const id = previous && !request.saveAs ? request.id : crypto.randomUUID();
        records.set(id, { file, directory, source: { stat: source.stat, digest: source.digest }, format: request.format });

        return { ok: true, id, name: path.basename(file) };
      } catch (error) {
        return error.conflict ? { conflict: true } : { error: isPermissionError(error) ? "Couldn't save this file. Choose another folder." : error.message };
      } finally {
        busy = false;
      }
    },
  };
}

module.exports = { createSaveFiles };
