/**
 * content.js - Content script for extracting main article content from web pages
 * Runs in the context of the active tab when triggered via scripting API
 */

(function() {
  'use strict';

  /**
   * Removes unwanted elements from a container
   * @param {Element} container - The container element to clean
   */
  function removeUnwantedElements(container) {
    // Elements to completely remove
    const selectorsToRemove = [
      'nav',
      'script',
      'style',
      'footer',
      'header',
      'noscript',
      'iframe',
      'svg',
      'canvas',
      'video',
      'audio',
      'form',
      'button',
      'input',
      'textarea',
      'select',
      'link',
      'meta',
      'template',
      'advertisement',
      '.advertisement',
      '#advertisement',
      '.ads',
      '#ads',
      '.ad-container',
      '#ad-container',
      '.sidebar',
      '#sidebar',
      '.side-bar',
      '#side-bar',
      '.comments',
      '#comments',
      '.comment-section',
      '#comment-section',
      '.social-share',
      '#social-share',
      '.share-buttons',
      '#share-buttons',
      '.related-posts',
      '#related-posts',
      '.newsletter',
      '#newsletter',
      '.popup',
      '#popup',
      '.modal',
      '#modal',
      '.overlay',
      '#overlay',
      '[class*="cookie"]',
      '[id*="cookie"]',
      '[class*="banner"]',
      '[id*="banner"]',
      '[role="navigation"]',
      '[role="complementary"]',
      '[aria-label*="advertisement"]',
      '[aria-label*="ad"]'
    ];

    selectorsToRemove.forEach(selector => {
      const elements = container.querySelectorAll(selector);
      elements.forEach(el => el.remove());
    });
  }

  /**
   * Converts image tags to text placeholders or removes them
   * @param {Element} container - The container element
   */
  function handleImages(container) {
    const images = container.querySelectorAll('img');
    images.forEach(img => {
      const altText = img.getAttribute('alt');
      if (altText && altText.trim()) {
        const placeholder = document.createElement('span');
        placeholder.textContent = `[Image: ${altText}]`;
        placeholder.style.color = '#888';
        placeholder.style.fontStyle = 'italic';
        img.parentNode.replaceChild(placeholder, img);
      } else {
        img.remove();
      }
    });

    // Also handle figure/figcaption
    const figures = container.querySelectorAll('figure');
    figures.forEach(figure => {
      const figcaption = figure.querySelector('figcaption');
      if (figcaption && figcaption.textContent.trim()) {
        const placeholder = document.createElement('p');
        placeholder.textContent = `[Figure: ${figcaption.textContent.trim()}]`;
        placeholder.style.color = '#888';
        placeholder.style.fontStyle = 'italic';
        figure.parentNode.replaceChild(placeholder, figure);
      } else {
        figure.remove();
      }
    });
  }

  /**
   * Sanitizes HTML by removing dangerous attributes
   * @param {Element} container - The container element to sanitize
   */
  function sanitizeAttributes(container) {
    const allElements = container.querySelectorAll('*');
    const dangerousAttrs = [
      'onclick', 'ondblclick', 'onmousedown', 'onmouseup', 'onmouseover',
      'onmousemove', 'onmouseout', 'onmouseenter', 'onmouseleave',
      'onkeydown', 'onkeypress', 'onkeyup', 'onload', 'onerror',
      'onsubmit', 'onreset', 'onfocus', 'onblur', 'onchange',
      'oninput', 'onscroll', 'onwheel', 'ondrag', 'ondrop',
      'style', 'data-*'
    ];

    allElements.forEach(el => {
      // Remove dangerous event handlers and style attributes
      const attrs = el.attributes;
      for (let i = attrs.length - 1; i >= 0; i--) {
        const attrName = attrs[i].name.toLowerCase();
        if (attrName.startsWith('on') || attrName === 'style' || attrName.startsWith('data-')) {
          el.removeAttribute(attrs[i].name);
        }
      }
    });
  }

  /**
   * Finds the main content container using heuristic scanning
   * @returns {Element|null} The main content container or null
   */
  function findMainContentContainer() {
    // Priority 1: Semantic HTML5 elements
    const semanticSelectors = ['article', 'main', '[role="main"]'];
    for (const selector of semanticSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        return element;
      }
    }

    // Priority 2: Common class/id patterns for main content
    const commonPatterns = [
      '#content', '.content',
      '#main', '.main',
      '#article', '.article',
      '.post', '.entry',
      '.article-content', '#article-content',
      '.post-content', '#post-content',
      '.story', '.story-content',
      '#body', '.body',
      '.document', '#document'
    ];

    for (const pattern of commonPatterns) {
      const element = document.querySelector(pattern);
      if (element && isContentRich(element)) {
        return element;
      }
    }

    // Priority 3: Find the largest text-dense container
    return findLargestTextContainer();
  }

  /**
   * Checks if an element has sufficient text content
   * @param {Element} element - The element to check
   * @returns {boolean} True if content-rich
   */
  function isContentRich(element) {
    const text = element.textContent || '';
    // Remove whitespace and check length
    const trimmedText = text.replace(/\s+/g, '').trim();
    return trimmedText.length > 200;
  }

  /**
   * Finds the largest text-dense container in the document
   * @returns {Element|null} The best candidate container
   */
  function findLargestTextContainer() {
    const candidates = [];
    const blockElements = document.querySelectorAll('div, section, article, main');

    blockElements.forEach(el => {
      // Skip elements that are likely containers for non-content
      const tagName = el.tagName.toLowerCase();
      const className = (el.className || '').toLowerCase();
      const id = (el.id || '').toLowerCase();

      // Skip obvious non-content containers
      if (className.includes('nav') || className.includes('menu') ||
          className.includes('sidebar') || className.includes('footer') ||
          className.includes('header') || className.includes('ad') ||
          id.includes('nav') || id.includes('menu') ||
          id.includes('sidebar') || id.includes('footer') ||
          id.includes('header') || id.includes('ad')) {
        return;
      }

      const text = el.textContent || '';
      const trimmedText = text.replace(/\s+/g, '').trim();
      const textLength = trimmedText.length;

      // Only consider elements with meaningful content
      if (textLength > 300) {
        // Calculate text density (ratio of text to total content)
        const htmlLength = el.innerHTML.length;
        const textDensity = textLength / (htmlLength || 1);

        candidates.push({
          element: el,
          textLength: textLength,
          textDensity: textDensity,
          score: textLength * textDensity
        });
      }
    });

    if (candidates.length === 0) {
      return document.body;
    }

    // Sort by score (combination of length and density)
    candidates.sort((a, b) => b.score - a.score);

    return candidates[0].element;
  }

  /**
   * Extracts and cleans the main content from the current page
   * @returns {{title: string, cleanHtml: string}} Extracted content object
   */
  function extractContent() {
    // Get page title
    let title = document.title || 'Untitled';
    
    // Try to get a better title from Open Graph or article metadata
    const ogTitle = document.querySelector('meta[property="og:title"]');
    const articleTitle = document.querySelector('h1, article h1, .title, #title');
    
    if (ogTitle && ogTitle.getAttribute('content')) {
      title = ogTitle.getAttribute('content').trim();
    } else if (articleTitle && articleTitle.textContent.trim()) {
      title = articleTitle.textContent.trim().split('\n')[0].substring(0, 200);
    }

    // Clean up title
    title = title.replace(/[<>]/g, '') || 'Untitled';

    // Find main content container
    const mainContainer = findMainContentContainer();
    
    if (!mainContainer) {
      return {
        title: title,
        cleanHtml: '<p>Unable to extract content from this page.</p>'
      };
    }

    // Clone the container to avoid modifying the original page
    const clone = mainContainer.cloneNode(true);

    // Remove unwanted elements
    removeUnwantedElements(clone);

    // Handle images
    handleImages(clone);

    // Sanitize attributes
    sanitizeAttributes(clone);

    // Convert relative links to absolute (optional, for reference)
    const baseUrl = new URL(document.location.href);
    const links = clone.querySelectorAll('a[href]');
    links.forEach(link => {
      const href = link.getAttribute('href');
      if (href && !href.startsWith('http://') && !href.startsWith('https://') && !href.startsWith('#')) {
        try {
          const absoluteUrl = new URL(href, baseUrl).href;
          link.setAttribute('href', absoluteUrl);
        } catch (e) {
          // Invalid URL, leave as is
        }
      }
    });

    // Get the cleaned HTML
    let cleanHtml = clone.innerHTML;

    // Basic cleanup of empty elements and excessive whitespace
    cleanHtml = cleanHtml.replace(/<([^>]+)>\s*<\/\1>/g, ''); // Remove empty tags
    cleanHtml = cleanHtml.replace(/\n\s*\n\s*\n/g, '\n\n'); // Reduce multiple newlines

    // If content is too short, warn the user
    const textContent = clone.textContent || '';
    if (textContent.replace(/\s+/g, '').length < 100) {
      cleanHtml = '<p><em>Note: The extracted content appears to be minimal. This page may not have a clear article structure.</em></p>' + cleanHtml;
    }

    return {
      title: title,
      cleanHtml: cleanHtml
    };
  }

  // Execute extraction and return result
  return extractContent();
})();
