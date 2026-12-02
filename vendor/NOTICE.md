# Vendored libraries

## Fonts (vendor/fonts/*.woff2)

Subsets (ASCII, Latin-1, punctuation, arrows, Hangul compatibility jamo and the 2,350 KS X 1001 syllables) made with
fontTools by `tools/build_fonts.py`; Noto Serif KR is the variable font instanced at weights 400/700/800 (900: headline
glyphs only). All under the SIL Open Font License 1.1; full text and copyright lines in `vendor/fonts/OFL.txt`.

- Noto Serif KR: (c) 2017-2024 Adobe (http://www.adobe.com/). Files `sr-400/700/800/900.woff2` (family `Sr`)
- DM Serif Display: Copyright 2014 - 2017 Adobe Systems Incorporated, with Reserved Font Name 'Source'. Copyright 2019 Google LLC. File `ds-400.woff2` (family `Ds`)
- Gothic A1 ExtraBold: (C) Copyright HanYang I&C Co.,Ltd. File `sn-800.woff2` (family `Sn`)
- Black Han Sans: Copyright 2015 The Black Han Sans Project Authors. File `bhs.woff2` (family `Bhs`) — collage design, `tools/build_fonts.py --zine`
- Nanum Pen Script: Copyright (c) 2010 NHN Corporation, designed by Sandoll Communications Inc. File `pen.woff2` (family `Pen`)
- Dokdo: Copyright (c) 2005-2017 FONTRIX. File `dokdo.woff2` (family `Dokdo`)
- Gowun Dodum: Copyright 2021 The Gowun Dodum Project Authors. File `gowun.woff2` (family `Gowun`)
  (sources: github.com/google/fonts, ofl/blackhansans · nanumpenscript · dokdo · gowundodum — all SIL OFL 1.1)
  The page itself (style.css) uses the same four files under page-only family names `PgBhs` · `PgPen` · `PgDokdo` · `PgGowun`.

## fflate 0.8.2

`vendor/fflate.js` is `esm/browser.js` from fflate 0.8.2 (https://github.com/101arrowz/fflate).

MIT License

Copyright (c) 2023 Arjun Barrett

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## JPEG encoder core (src/render/jpeg.js)

`src/render/jpeg.js` is a rewrite (streaming bit writer, typed arrays) of the encoder in jpeg-js 0.4.4 (https://github.com/jpeg-js/jpeg-js, `lib/encoder.js`), itself a port of the Adobe JPEG encoder by Andreas Ritter. Both notices below (BSD 3-clause).

### Adobe Systems Incorporated (header of lib/encoder.js)

Copyright (c) 2008, Adobe Systems Incorporated
All rights reserved.

Redistribution and use in source and binary forms, with or without 
modification, are permitted provided that the following conditions are
met:

* Redistributions of source code must retain the above copyright notice, 
  this list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright
  notice, this list of conditions and the following disclaimer in the 
  documentation and/or other materials provided with the distribution.

* Neither the name of Adobe Systems Incorporated nor the names of its 
  contributors may be used to endorse or promote products derived from 
  this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS
IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO,
THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR
PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR 
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL,
EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO,
PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR
PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF
LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING
NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

The original file also carries the attribution line (no separate copyright statement):
"JPEG encoder ported to JavaScript and optimized by Andreas Ritter, www.bytestrom.eu, 11/2009".

### jpeg-js (LICENSE)

Copyright (c) 2014, Eugene Ware
All rights reserved.
  
Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:  

1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.  
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.  
3. Neither the name of Eugene Ware nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.  
  
THIS SOFTWARE IS PROVIDED BY EUGENE WARE ''AS IS'' AND ANY
EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL EUGENE WARE BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND
ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

## Noto Sans KR (UI font)

`vendor/fonts/ui/NotoSansKR-subset.woff2` is a subset (ASCII + KS X 1001 Hangul + the page's own characters) of the variable font Noto Sans KR, made by `tools/make_ui_assets.py`. Since the collage restyle (2026-12-02) the page no longer references it.

Copyright 2014-2021 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'. Noto is a trademark of Google LLC.

This Font Software is licensed under the SIL Open Font License, Version 1.1 (https://openfontlicense.org). The Font Software may be used, studied, modified and redistributed freely as long as it is not sold by itself; any derivative must keep this copyright notice and license, and must not use the Reserved Font Name.
