const fs = require('node:fs');
const path = require('node:path');

function createCredentialStore({ dir, safeStorage, platform = process.platform }) {
  const file = (name) => path.join(dir(), name);

  function writeAtomic(name, contents) {
    fs.mkdirSync(dir(), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file(name) + '.tmp', contents, { mode: 0o600 });
    fs.renameSync(file(name) + '.tmp', file(name));
  }

  // Linux without a keyring "encrypts" with a key that is the same on every computer. That protects nothing.
  const isHardcodedKey = () => platform === 'linux' && safeStorage.getSelectedStorageBackend() === 'basic_text';
  const canEncrypt = async () => (await safeStorage.isAsyncEncryptionAvailable()) && !isHardcodedKey();

  return {
    canEncrypt,
    hasFile: (name) => fs.existsSync(file(name)),
    removeFile: (name) => {
      try {
        fs.rmSync(file(name), { force: true });
      } catch {}
    },
    async readSecret(name, { purgeHardcoded = false } = {}) {
      if (!fs.existsSync(file(name)) || !(await safeStorage.isAsyncEncryptionAvailable())) return null;

      if (isHardcodedKey()) {
        if (purgeHardcoded) fs.rmSync(file(name), { force: true });

        return null;
      }

      const { result } = await safeStorage.decryptStringAsync(fs.readFileSync(file(name)));

      return result;
    },
    async writeSecret(name, plaintext) {
      writeAtomic(name, await safeStorage.encryptStringAsync(plaintext));
    },
    readJson(name) {
      try {
        return JSON.parse(fs.readFileSync(file(name), 'utf8'));
      } catch {
        return null;
      }
    },
    writeJson(name, value) {
      writeAtomic(name, JSON.stringify(value));
    },
  };
}

module.exports = { createCredentialStore };
