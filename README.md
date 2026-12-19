 PDF Bookmark Editor (chrome, firefox, librewolf, edge)

 https://mrfragger.github.io/pdf-bookmark-editor

- PDF and all data stays local, no data uploaded
- Add / Edit bookmarks with vertical position (jumping to exact location of text in a page)
- add chapter, section or subsection bookmarks
- select text in pdf to use for bookmark title
- load existing bookmarks
- import or export bookmarks to a text file
- Generate Bookmarks from Headings (same font size or range, same font, same color)
- Generate Bookmarks from TOC (table of contents)
- grayscale (default), dark and light modes
- zoom in/out and zooms to page width by default
- Titlelize chapter titles Aa
- merge PDFS retaining existing bookmarks
- rearrange order of PDFs to merge
- rotate, delete pages
- select all, none, even, odd, invert
- select ranges 22-34, 38, 42, 44-56
- visually drag page thumbnails to reorder
- undo multiple times
- minisearch multi term search, bm25
- ranking score search results
- since most PDF viewers only allow searching on one term
- PWA (progressive web app), installs offline
- Librewolf/Firefox bookmark and it'll be cached
- Split a 2 column or 3 column PDF into 1 column for readability rather than printout
- `mutool poster -x 3 -y 1 input.pdf out.pdf` is same thing with `brew install mupdf` splitting 3 columns into one but doing it with PDFlib makes it easy for the average user
- PDF to HTML using avif images.  Idea is to get it 30 to 50% smaller than a PDF tht is already compressed.  Either as a zip file with an index.html an an avif images dir or a single html file with avif images embedded using base64 encoding (adds 33% overhead for images)

- Combine Images: merge multiple photos into one image (horizontal, vertical, grid or masonry) and save as JPG, PNG or AVIF using the same avif encoder
- Masonry avif Gallery: drop images or folders and get a ZIP of lazy-loaded masonry galleries (avif thumbnails + images, lightbox, random slideshow). Needs jszip.min.js alongside it

![](pdfbookmarkeditor.jpg)
![](pdfbookmarkpages.jpg)
![](pdfbookmarksearch.jpg)
![](pdfcolumnsplitter.jpg)

 There should be a free PDF editor for bookmarks without ads, freemium or a subscription.  I looked but never could find one.  Just a few python command line ones that work great for advanced users. This app is all local.  No cdn (content delivery networks) either just 5 files loaded ~4MB total (index.html 120KB, pdf.worker.min.js 1.1MB, pdf-lib.min.js 525KB, pdf.min.js 320KB, index.min.js 19KB).  If you use the PDF to HTML then an additional (avif_enc.wasm.gz 1.1MB, avif_enc.js 40KB) are loaded.

For annotation, adding text, highlighting, adding a signature just open PDF in Firefox / Librewolf.

Crop function isn't practical in this app.

![](pdfbookmarkgenerate.jpg)

Click Compress icon,  to copy to terminal,  open terminal where pdf is located then paste command to compress PDF

The commands below give an example of the commands you copy which already have the filename of the input and output.  Just make sure to open your terminal in the same directory as the pdf you wish to compress.

Use Ghostscript (free AGPL) for PDF compression: [Windows](https://www.ghostscript.com/download/gsdnld.html)
```bash
brew install gs         sudo apt install gs      choco install gs 

# /screen smallest size (72 dpi, lower quality) or /ebook balance size
# and quality (150 dpi) or /printer high quality (300 dpi)
gs -sDEVICE=pdfwrite -dPDFSETTINGS=/screen -dNOPAUSE -dBATCH -sOutputFile=compressed.pdf input.pdf

# -dSubsetFonts=true  add this which removes unused glpyhs 
# in fonts to save even more file size
gs -sDEVICE=pdfwrite -dSubsetFonts=true -dPDFSETTINGS=/screen -dNOPAUSE -dBATCH -sOutputFile=compressed.pdf input.pdf
```

[Showcase: Islamic pamphlets](https://mrfragger.github.io/pdf-bookmark-editor/showcase/) PDF column splits & PDF-to-HTML

26 PDF files size 1,076MB → 284.80MB ZIPs (~74% smaller) 1,856 pages
