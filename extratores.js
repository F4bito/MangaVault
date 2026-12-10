// ============================================================================
// EXTRATORES.JS - Plugins de Extração por Domínio do MangaVault
// ============================================================================
// Contrato de retorno padrão para qualquer extrator:
// {
//   titulo: string,
//   autor: string,
//   autorUrl: string,
//   capa: string,
//   sinopse: string,
//   tags: string[]
// }

window.MangaVaultExtractors = {
  // Função auxiliar para resolver URLs relativas (ex: "/tags/autor/" -> "https://bakai.org/tags/autor/")
  resolveUrl(href, baseUrl) {
    if (!href) return '';
    try {
      return new URL(href, baseUrl).href;
    } catch (e) {
      return href;
    }
  },

  // Verifica se existe um extrator dedicado para a URL informada
  getDomainKey(url) {
    try {
      const hostname = new URL(url).hostname.replace(/^www\./, '').toLowerCase();
      if (this.sites[hostname]) return hostname;
      // Verifica subdomínios ou variações (ex: br.bakai.org -> bakai.org)
      const matched = Object.keys(this.sites).find(
        domain => hostname === domain || hostname.endsWith('.' + domain)
      );
      return matched || null;
    } catch (e) {
      return null;
    }
  },

  // Executa o extrator específico (se existir) e completa lacunas com o padrão
  extract(rawHtml, url) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, 'text/html');
    const domainKey = this.getDomainKey(url);

    let customResult = {};
    let usedCustom = false;

    if (domainKey && typeof this.sites[domainKey] === 'function') {
      try {
        customResult = this.sites[domainKey](doc, url) || {};
        usedCustom = true;
      } catch (err) {
        console.error(`Erro no extrator dedicado (${domainKey}):`, err);
      }
    }

    const fallbackResult = this.defaultExtractor(doc, url);

    // Mescla: prioridade total para o extrator dedicado, usando o padrão apenas onde ficou vazio
    const tags = Array.from(
      new Set([
        ...(Array.isArray(customResult.tags) ? customResult.tags : []),
        ...(customResult.tags && customResult.tags.length > 0 ? [] : fallbackResult.tags)
      ])
    ).filter(Boolean);

    return {
      usedCustom,
      domainKey,
      data: {
        titulo: (customResult.titulo || fallbackResult.titulo || '').trim(),
        autor: (customResult.autor || fallbackResult.autor || '').trim(),
        autorUrl: (customResult.autorUrl || fallbackResult.autorUrl || '').trim(),
        capa: (customResult.capa || fallbackResult.capa || '').trim(),
        sinopse: (customResult.sinopse || fallbackResult.sinopse || '').trim(),
        tags
      }
    };
  },

  // ==========================================================================
  // EXTRATORES DEDICADOS POR SITE (Adicione novas funções aqui)
  // ==========================================================================
  sites: {
    'bakai.org': function (doc, baseUrl) {
      const result = {
        titulo: '',
        autor: '',
        autorUrl: '',
        capa: '',
        sinopse: '',
        tags: []
      };

      // 1. Tags via .mangaGenres__list
      doc.querySelectorAll('.mangaGenres__list .mangaGenres__item a, .mangaGenres__list a').forEach(link => {
        const text = link.textContent.trim();
        if (text) result.tags.push(text);
      });

      // 2. Autor e Link do Autor via .mangaInfoBox__row
      doc.querySelectorAll('.mangaInfoBox__row').forEach(row => {
        const label = row.querySelector('.mangaInfoBox__label')?.textContent.trim().toLowerCase() || '';
        if (label.includes('artista') || label.includes('autor') || label.includes('author')) {
          const valueEl = row.querySelector('.mangaInfoBox__value');
          if (valueEl) {
            const linkEl = valueEl.querySelector('a');
            if (linkEl) {
              result.autor = linkEl.textContent.trim();
              result.autorUrl = window.MangaVaultExtractors.resolveUrl(linkEl.getAttribute('href'), baseUrl);
            } else {
              const plain = valueEl.textContent.trim();
              if (plain) result.autor = plain;
            }
          }
        }
      });

      // 3. Título
      const h1Title = doc.querySelector('h1.ipsType_pageTitle, .mangaHeader__title, h1')?.textContent.trim();
      const ogTitle = doc.querySelector('meta[property="og:title"]')?.content || '';
      result.titulo = (h1Title || ogTitle)
        .replace(/ - Ler Online.*/i, '')
        .replace(/ \| .*/, '')
        .trim();

      // 4. Capa
      const coverEl = doc.querySelector('.mangaCover img, .ipsImage[data-src], meta[property="og:image"]');
      if (coverEl) {
        const rawSrc = coverEl.getAttribute('content') || coverEl.getAttribute('data-src') || coverEl.getAttribute('src');
        result.capa = window.MangaVaultExtractors.resolveUrl(rawSrc, baseUrl);
      }

      // 5. Sinopse
      const descEl = doc.querySelector('.mangaSynopsis, .ipsType_richText[data-controller]');
      if (descEl) {
        result.sinopse = descEl.textContent.trim();
      }

      return result;
    }
  },

  // ==========================================================================
  // EXTRATOR PADRÃO (Fallback via JSON-LD e OpenGraph)
  // ==========================================================================
  defaultExtractor(doc, baseUrl) {
    const result = {
      titulo: '',
      autor: '',
      autorUrl: '',
      capa: '',
      sinopse: '',
      tags: []
    };

    // JSON-LD (Yoast SEO / Schema.org)
    doc.querySelectorAll('script[type="application/ld+json"]').forEach(script => {
      try {
        const parsed = JSON.parse(script.textContent);
        const graph = parsed['@graph'] || [parsed];
        graph.forEach(item => {
          if (Array.isArray(item.keywords)) {
            result.tags.push(...item.keywords.map(k => String(k).trim()));
          } else if (typeof item.keywords === 'string') {
            result.tags.push(...item.keywords.split(',').map(k => k.trim()));
          }
          if (item.thumbnailUrl && !result.capa) result.capa = item.thumbnailUrl;
          if (item.headline && !result.titulo) result.titulo = item.headline;
        });
      } catch (e) {}
    });

    // Meta keywords
    const metaKeywords = doc.querySelector('meta[name="keywords"]')?.content;
    if (metaKeywords) {
      result.tags.push(...metaKeywords.split(',').map(k => k.trim()));
    }

    // Título
    const ogTitle = doc.querySelector('meta[property="og:title"]')?.content;
    const pageTitle = doc.querySelector('title')?.textContent;
    if (!result.titulo) {
      result.titulo = (ogTitle || pageTitle || '')
        .replace(/ - Ler Online.*/i, '')
        .replace(/ \| .*/, '')
        .trim();
    }

    // Capa
    if (!result.capa) {
      const ogImg = doc.querySelector('meta[property="og:image"]')?.content;
      const fallbackImg = doc.querySelector('article img, .entry-content img, .cover img')?.getAttribute('src');
      result.capa = this.resolveUrl(ogImg || fallbackImg || '', baseUrl);
    }

    // Autor por texto explícito
    const fullText = doc.body?.textContent || '';
    const authorMatch = fullText.match(/(?:Artista|Autor|Author)\s*:\s*([^|<>\n\r]+)/i);
    if (authorMatch && authorMatch[1]) {
      result.autor = authorMatch[1].trim();
    }

    // Sinopse filtrada
    const rawDesc =
      doc.querySelector('meta[property="og:description"]')?.content ||
      doc.querySelector('meta[name="description"]')?.content ||
      '';
    const isGeneric = /leia agora|ler online|completo em português|baixe gratis/i.test(rawDesc);
    if (rawDesc && !isGeneric) {
      result.sinopse = rawDesc.trim();
    }

    return result;
  }
};
