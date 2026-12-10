// ============================================================================
// APP.JS - Núcleo Compartilhado de Dados, Migração v2 e Utilitários
// ============================================================================

const STORAGE_KEY_V2 = 'mangaVault_v2';
const LEGACY_KEY_V1 = 'mangaVaultData';
const LEGACY_BACKUP_KEY = 'mangaVaultData_v1_backup';

window.MangaVault = {
  // Estrutura padrão do banco v2
  createEmptyStore() {
    return {
      app: 'MangaVault',
      schemaVersion: 2,
      updatedAt: new Date().toISOString(),
      data: {
        mangas: [],
        manhwas: [],
        series: [],
        links: []
      }
    };
  },

  // Normaliza um item de Mangá garantindo todos os campos v2
  normalizeManga(item) {
    return {
      id: item.id || ('mg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)),
      url: item.url || '',
      title: item.title || '',
      altTitle: item.altTitle || '',
      author: item.author || 'Login Necessário',
      authorUrl: item.authorUrl || '',
      source: item.source || '',
      status: item.status || 'Lido',
      cover: item.cover || '',
      synopsis: item.synopsis || '',
      tags: Array.isArray(item.tags) ? item.tags : [],
      favorite: !!item.favorite,
      volumes: Array.isArray(item.volumes) ? item.volumes : [],
      updatedAt: item.updatedAt || new Date().toISOString()
    };
  },

  // Normaliza um item de Manhwa garantindo todos os campos v2
  normalizeManhwa(item) {
    return {
      id: item.id || ('mw_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7)),
      url: item.url || '',
      title: item.title || '',
      altTitle: item.altTitle || '',
      author: item.author || 'Login Necessário',
      authorUrl: item.authorUrl || '',
      source: item.source || '',
      status: item.status || 'Lendo',
      cover: item.cover || '',
      synopsis: item.synopsis || '',
      tags: Array.isArray(item.tags) ? item.tags : [],
      favorite: !!item.favorite,
      lastChapter: item.lastChapter || '',
      favoriteChapters: Array.isArray(item.favoriteChapters) ? item.favoriteChapters : [],
      updatedAt: item.updatedAt || new Date().toISOString()
    };
  },

  // Carrega dados e executa migração automática v1 -> v2 se necessário
  loadStore() {
    const rawV2 = localStorage.getItem(STORAGE_KEY_V2);
    if (rawV2) {
      try {
        const parsed = JSON.parse(rawV2);
        if (parsed && parsed.data) {
          parsed.data.mangas = (parsed.data.mangas || []).map(m => this.normalizeManga(m));
          parsed.data.manhwas = (parsed.data.manhwas || []).map(m => this.normalizeManhwa(m));
          parsed.data.series = parsed.data.series || [];
          parsed.data.links = parsed.data.links || [];
          return parsed;
        }
      } catch (e) {
        console.error('Erro ao ler mangaVault_v2:', e);
      }
    }

    // Verifica se existem dados antigos da versão v1 para migrar automaticamente
    const rawV1 = localStorage.getItem(LEGACY_KEY_V1);
    const store = this.createEmptyStore();

    if (rawV1) {
      try {
        const legacyList = JSON.parse(rawV1);
        if (Array.isArray(legacyList) && legacyList.length > 0) {
          // Salva cópia de segurança intacta antes de migrar
          if (!localStorage.getItem(LEGACY_BACKUP_KEY)) {
            localStorage.setItem(LEGACY_BACKUP_KEY, rawV1);
          }
          store.data.mangas = legacyList.map(item => this.normalizeManga(item));
          this.saveStore(store);
          console.info(`MangaVault: ${legacyList.length} mangás migrados automaticamente para v2.`);
        }
      } catch (e) {
        console.error('Erro na migração v1 -> v2:', e);
      }
    }

    return store;
  },

  saveStore(store) {
    store.schemaVersion = 2;
    store.updatedAt = new Date().toISOString();
    localStorage.setItem(STORAGE_KEY_V2, JSON.stringify(store));
  },

  // Verifica se faltam dados essenciais no card
  isItemPending(item) {
    const noCover = !item.cover || item.cover.trim() === '';
    const defaultAuthor = !item.author || item.author === 'Login Necessário';
    const fewTags = !item.tags || item.tags.filter(t => t !== item.source).length === 0;
    return noCover || defaultAuthor || fewTags;
  },

  // Normaliza título removendo sufixos de volume/capítulo para detectar obras semelhantes
  normalizeBaseTitle(title) {
    if (!title) return '';
    return title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\b(vol\.?|volume|cap\.?|capitulo|chapter|part|parte|tomo|season|temporada)\s*\d+\b/gi, '')
      .replace(/[#\-–—:]\s*\d+\s*$/g, '')
      .replace(/\b\d+\s*$/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  },

  // Busca obras semelhantes na biblioteca (Mangás ou Manhwas)
  findSimilarItems(title, type = 'manga', excludeId = null) {
    const baseQuery = this.normalizeBaseTitle(title);
    if (!baseQuery || baseQuery.length < 3) return [];

    const store = this.loadStore();
    const list = type === 'manhwa' ? store.data.manhwas : store.data.mangas;

    return list.filter(item => {
      if (excludeId && item.id === excludeId) return false;
      const baseTitle = this.normalizeBaseTitle(item.title);
      const baseAlt = this.normalizeBaseTitle(item.altTitle);
      if (!baseTitle && !baseAlt) return false;

      return (
        baseTitle === baseQuery ||
        (baseAlt && baseAlt === baseQuery) ||
        (baseQuery.length >= 5 && (baseTitle.includes(baseQuery) || baseQuery.includes(baseTitle)))
      );
    });
  },

  // Exportação unificada v2
  exportBackup() {
    const store = this.loadStore();
    store.exportedAt = new Date().toISOString();
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(store, null, 2));
    const anchor = document.createElement('a');
    anchor.setAttribute('href', dataStr);
    anchor.setAttribute('download', `mangavault_v2_backup_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    this.toast('Backup completo (v2) exportado!', 'success');
  },

  // Importação unificada (aceita tanto o formato novo v2 quanto o formato antigo v1)
  importBackup(event, onComplete) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = e => {
      try {
        const imported = JSON.parse(e.target.result);
        const store = this.loadStore();

        if (Array.isArray(imported)) {
          // Arquivo legado v1
          const existingUrls = new Set(store.data.mangas.map(m => m.url.toLowerCase()));
          let added = 0;
          imported.forEach(raw => {
            const norm = this.normalizeManga(raw);
            if (!existingUrls.has(norm.url.toLowerCase())) {
              store.data.mangas.push(norm);
              added++;
            }
          });
          this.saveStore(store);
          this.toast(`Backup antigo importado! ${added} mangás adicionados.`, 'success');
        } else if (imported && imported.data) {
          // Arquivo v2
          const mergeByUrl = (targetList, incomingList, normalizer) => {
            const existingUrls = new Set(targetList.map(i => (i.url || '').toLowerCase()));
            let count = 0;
            (incomingList || []).forEach(raw => {
              const norm = normalizer(raw);
              if (!norm.url || !existingUrls.has(norm.url.toLowerCase())) {
                targetList.push(norm);
                count++;
              }
            });
            return count;
          };

          const addedMangas = mergeByUrl(store.data.mangas, imported.data.mangas, i => this.normalizeManga(i));
          const addedManhwas = mergeByUrl(store.data.manhwas, imported.data.manhwas, i => this.normalizeManhwa(i));
          this.saveStore(store);
          this.toast(`Backup v2 importado! (+${addedMangas} mangás, +${addedManhwas} manhwas)`, 'success');
        } else {
          this.toast('Formato de arquivo JSON inválido.', 'error');
          return;
        }

        if (typeof onComplete === 'function') onComplete();
      } catch (err) {
        this.toast('Erro ao ler o arquivo de backup.', 'error');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  },

  // Sistema global de Toast
  toast(message, type = 'success') {
    let container = document.getElementById('toastContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toastContainer';
      container.className = 'fixed bottom-5 right-5 z-50 flex flex-col gap-2 pointer-events-none';
      document.body.appendChild(container);
    }

    const styles = {
      success: 'bg-gray-900 border-brand-500/70 text-gray-100',
      warning: 'bg-amber-950/95 border-amber-500/70 text-amber-100',
      error: 'bg-red-950/95 border-red-500/70 text-red-100',
      info: 'bg-gray-900 border-gray-700 text-gray-200'
    };

    const icons = {
      success: 'fa-circle-check text-brand-400',
      warning: 'fa-triangle-exclamation text-amber-400',
      error: 'fa-circle-xmark text-red-400',
      info: 'fa-circle-info text-blue-400'
    };

    const toast = document.createElement('div');
    toast.className = `pointer-events-auto flex items-center gap-2.5 px-4 py-3 rounded-xl border shadow-2xl backdrop-blur-md text-xs font-medium transition-all duration-300 transform translate-y-2 opacity-0 ${styles[type] || styles.info}`;
    toast.innerHTML = `<i class="fa-solid ${icons[type] || icons.info} text-sm"></i><span>${message}</span>`;
    container.appendChild(toast);

    requestAnimationFrame(() => toast.classList.remove('translate-y-2', 'opacity-0'));
    setTimeout(() => {
      toast.classList.add('translate-y-2', 'opacity-0');
      setTimeout(() => toast.remove(), 300);
    }, 3200);
  }
};
