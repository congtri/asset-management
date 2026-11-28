export class MockDirectory {
  name: string
  kind = 'directory' as const
  files = new Map<string, string>()
  permission: PermissionState = 'granted'

  constructor(name = 'Backups') {
    this.name = name
  }

  async queryPermission(): Promise<PermissionState> {
    return this.permission
  }

  async requestPermission(): Promise<PermissionState> {
    if (this.permission === 'prompt') this.permission = 'granted'
    return this.permission
  }

  async getFileHandle(
    name: string,
    options?: { create?: boolean },
  ): Promise<FileSystemFileHandle> {
    if (!this.files.has(name)) {
      if (!options?.create) {
        throw new DOMException(`File not found: ${name}`, 'NotFoundError')
      }
      this.files.set(name, '')
    }
    const directory = this
    const handle = {
      kind: 'file' as const,
      name,
      async getFile(): Promise<File> {
        return new File([directory.files.get(name) ?? ''], name, {
          type: 'application/json',
        })
      },
      async createWritable() {
        let buffer = ''
        return {
          async write(chunk: string | BufferSource | Blob) {
            if (typeof chunk === 'string') {
              buffer = chunk
            } else if (chunk instanceof Blob) {
              buffer = await chunk.text()
            } else if (chunk instanceof ArrayBuffer) {
              buffer = new TextDecoder().decode(chunk)
            } else {
              buffer = new TextDecoder().decode(chunk)
            }
          },
          async close() {
            directory.files.set(name, buffer)
          },
          async abort() {
            // no-op
          },
        }
      },
    }
    return handle as unknown as FileSystemFileHandle
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.files.delete(name)) {
      throw new DOMException(`File not found: ${name}`, 'NotFoundError')
    }
  }

  async *keys(): AsyncIterableIterator<string> {
    for (const name of [...this.files.keys()]) {
      yield name
    }
  }

  asHandle(): FileSystemDirectoryHandle {
    return this as unknown as FileSystemDirectoryHandle
  }
}
