/**
 * popup.js - Main application logic for PageToEPUB extension
 * Coordinates content extraction, EPUB generation, and file download
 */

(function() {
  'use strict';

  // DOM Elements
  const bookTitleInput = document.getElementById('bookTitle');
  const authorNameInput = document.getElementById('authorName');
  const convertBtn = document.getElementById('convertBtn');
  const statusDiv = document.getElementById('status');

  /**
   * Displays a status message to the user
   * @param {string} message - The message to display
   * @param {'success'|'error'|'info'} type - The type of status
   */
  function showStatus(message, type) {
    statusDiv.textContent = message;
    statusDiv.className = 'visible ' + type;
  }

  /**
   * Hides the status message
   */
  function hideStatus() {
    statusDiv.className = '';
    statusDiv.textContent = '';
  }

  /**
   * Escapes special XML characters in a string
   * @param {string} str - The string to escape
   * @returns {string} The escaped string
   */
  function escapeXml(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  /**
   * Generates a unique identifier for EPUB
   * @returns {string} A UUID-like identifier
   */
  function generateUid() {
    return 'urn:uuid:' + 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
      const r = Math.random() * 16 | 0;
      const v = c === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  /**
   * Creates the mimetype file content
   * @returns {string} The mimetype content
   */
  function createMimetype() {
    return 'application/epub+zip';
  }

  /**
   * Creates the container.xml content
   * @returns {string} The container.xml content
   */
  function createContainerXml() {
    return `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`;
  }

  /**
   * Creates the chapter XHTML content
   * @param {string} title - The chapter/book title
   * @param {string} contentHtml - The HTML content to wrap
   * @returns {string} The complete XHTML document
   */
  function createChapterXhtml(title, contentHtml) {
    const escapedTitle = escapeXml(title);
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
<head>
  <meta charset="utf-8"/>
  <title>${escapedTitle}</title>
  <style type="text/css">
    body {
      font-family: serif;
      line-height: 1.6;
      margin: 1em;
      padding: 0;
    }
    h1, h2, h3, h4, h5, h6 {
      font-family: sans-serif;
      margin-top: 1.5em;
      margin-bottom: 0.5em;
    }
    p {
      margin: 0.5em 0;
      text-align: justify;
    }
    img {
      max-width: 100%;
      height: auto;
    }
    blockquote {
      margin: 1em 2em;
      font-style: italic;
    }
    pre, code {
      font-family: monospace;
      background-color: #f5f5f5;
      padding: 0.2em 0.4em;
    }
    pre {
      padding: 1em;
      overflow-x: auto;
    }
    a {
      color: #0066cc;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
  </style>
</head>
<body>
${contentHtml}
</body>
</html>`;
  }

  /**
   * Creates the NCX (table of contents) content
   * @param {string} title - The book title
   * @param {string} uid - The unique identifier
   * @returns {string} The NCX content
   */
  function createNcx(title, uid) {
    const escapedTitle = escapeXml(title);
    const escapedTitleForNav = escapeXml(title.substring(0, 50));
    return `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
  <head>
    <meta name="dtb:uid" content="${uid}"/>
    <meta name="dtb:depth" content="1"/>
    <meta name="dtb:totalPageCount" content="0"/>
    <meta name="dtb:maxPageNumber" content="0"/>
  </head>
  <docTitle>
    <text>${escapedTitle}</text>
  </docTitle>
  <navMap>
    <navPoint id="navpoint-1" playOrder="1">
      <navLabel>
        <text>${escapedTitleForNav}</text>
      </navLabel>
      <content src="text/chapter1.xhtml"/>
    </navPoint>
  </navMap>
</ncx>`;
  }

  /**
   * Creates the OPF (package) content
   * @param {string} title - The book title
   * @param {string} author - The author name
   * @param {string} uid - The unique identifier
   * @returns {string} The OPF content
   */
  function createOpf(title, author, uid) {
    const escapedTitle = escapeXml(title);
    const escapedAuthor = escapeXml(author);
    const date = new Date().toISOString();
    
    return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid-id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid-id">${uid}</dc:identifier>
    <dc:title>${escapedTitle}</dc:title>
    <dc:creator id="creator">${escapedAuthor}</dc:creator>
    <dc:language>en</dc:language>
    <dc:date>${date}</dc:date>
    <dc:publisher>PageToEPUB</dc:publisher>
    <meta property="dcterms:modified">${new Date().toISOString().split('.')[0]}Z</meta>
  </metadata>
  <manifest>
    <item id="chapter1" href="text/chapter1.xhtml" media-type="application/xhtml+xml"/>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="chapter1" linear="yes"/>
  </spine>
</package>`;
  }

  /**
   * Checks if the current URL is a restricted page
   * @param {string} url - The URL to check
   * @returns {boolean} True if the URL is restricted
   */
  function isRestrictedUrl(url) {
    const restrictedPrefixes = [
      'about:',
      'chrome:',
      'resource:',
      'view-source:',
      'data:',
      'javascript:',
      'blob:',
      'moz-extension:',
      'addons.mozilla.org',
      'support.mozilla.org',
      'accounts.firefox.com'
    ];

    const lowerUrl = url.toLowerCase();
    return restrictedPrefixes.some(prefix => lowerUrl.startsWith(prefix) || lowerUrl.includes(prefix));
  }

  /**
   * Main function to extract content and generate EPUB
   */
  async function convertToEpub() {
    try {
      // Get input values
      let bookTitle = bookTitleInput.value.trim();
      const authorName = authorNameInput.value.trim() || 'jshlks';

      if (!bookTitle) {
        showStatus('Please enter a book title.', 'error');
        return;
      }

      // Disable button during processing
      convertBtn.disabled = true;
      showStatus('Getting page information...', 'info');

      // Get the active tab
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      
      if (!tabs || tabs.length === 0) {
        throw new Error('No active tab found.');
      }

      const activeTab = tabs[0];
      const tabUrl = activeTab.url || '';

      // Check if URL is restricted
      if (isRestrictedUrl(tabUrl)) {
        throw new Error('Cannot process this page. System pages and browser internal pages are not supported.');
      }

      // Use default title if not provided
      if (!bookTitle) {
        bookTitle = activeTab.title || 'Untitled';
        bookTitleInput.value = bookTitle;
      }

      showStatus('Extracting content from page...', 'info');

      // Execute content script to extract content
      const results = await browser.scripting.executeScript({
        target: { tabId: activeTab.id },
        files: ['content.js']
      });

      if (!results || results.length === 0 || !results[0].result) {
        throw new Error('Failed to extract content. The page may have restrictions or no readable content.');
      }

      const extractedContent = results[0].result;
      const pageTitle = extractedContent.title || bookTitle;
      const cleanHtml = extractedContent.cleanHtml || '<p>No content could be extracted.</p>';

      showStatus('Building EPUB file...', 'info');

      // Create JSZip instance
      const zip = new JSZip();

      // Generate unique identifier
      const uid = generateUid();

      // a) Add mimetype file FIRST with STORE compression (must be uncompressed)
      zip.file('mimetype', createMimetype(), {
        compression: 'STORE',
        binary: false
      });

      // b) Add META-INF/container.xml
      zip.file('META-INF/container.xml', createContainerXml(), {
        binary: false
      });

      // c) Add OEBPS/text/chapter1.xhtml
      const chapterXhtml = createChapterXhtml(pageTitle, cleanHtml);
      zip.file('OEBPS/text/chapter1.xhtml', chapterXhtml, {
        binary: false
      });

      // d) Add OEBPS/toc.ncx
      const ncxContent = createNcx(pageTitle, uid);
      zip.file('OEBPS/toc.ncx', ncxContent, {
        binary: false
      });

      // e) Add OEBPS/content.opf
      const opfContent = createOpf(pageTitle, authorName, uid);
      zip.file('OEBPS/content.opf', opfContent, {
        binary: false
      });

      showStatus('Compressing EPUB archive...', 'info');

      // Generate the ZIP blob
      const epubBlob = await zip.generateAsync({
        type: 'blob',
        mimeType: 'application/epub+zip',
        compression: 'DEFLATE',
        compressionOptions: {
          level: 6
        }
      });

      showStatus('Starting download...', 'info');

      // Create object URL for the blob
      const blobUrl = URL.createObjectURL(epubBlob);

      // Sanitize filename for download
      const safeFilename = pageTitle
        .replace(/[^a-z0-9\u00C0-\u024F\- ]/gi, '_')
        .replace(/\s+/g, '_')
        .substring(0, 100) + '.epub';

      // Download the file using browser.downloads API
      await browser.downloads.download({
        url: blobUrl,
        filename: safeFilename,
        saveAs: true,
        conflictAction: 'uniquify'
      });

      // Clean up the object URL after a short delay
      setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 1000);

      showStatus('EPUB file downloaded successfully!', 'success');

    } catch (error) {
      console.error('PageToEPUB Error:', error);
      
      let errorMessage = error.message || 'An unknown error occurred.';
      
      // Provide user-friendly messages for common errors
      if (errorMessage.includes('Cannot access contents of the page')) {
        errorMessage = 'Cannot access this page. It may be a protected system page or browser internal page.';
      } else if (errorMessage.includes('No active tab')) {
        errorMessage = 'No active tab found. Please open a web page first.';
      } else if (errorMessage.includes('Failed to extract')) {
        errorMessage = 'Content extraction failed. Try refreshing the page and trying again.';
      }

      showStatus(errorMessage, 'error');
    } finally {
      // Re-enable the button
      convertBtn.disabled = false;
    }
  }

  /**
   * Initializes the popup interface
   */
  async function init() {
    try {
      // Get the active tab to pre-fill the title
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      
      if (tabs && tabs.length > 0 && tabs[0]) {
        const tab = tabs[0];
        
        // Pre-fill book title with page title if available
        if (tab.title && !bookTitleInput.value) {
          bookTitleInput.value = tab.title.substring(0, 200);
        }
      }
    } catch (error) {
      console.warn('Could not pre-fill title:', error);
      // Continue without pre-filling
    }

    // Set default author
    if (!authorNameInput.value) {
      authorNameInput.value = 'jshlks';
    }
  }

  // Event listener for the convert button
  convertBtn.addEventListener('click', convertToEpub);

  // Initialize the popup
  init();
})();
