# pdf-renderer: XeLaTeX with the TeX Gyre fonts and the resume fonts (Roboto, Inter...), and LibreOffice for Word files, behind a tiny
# HTTP server (server.py).
# Built and started with `pnpm pdf:up`. Only our API talks to it.
# Ubuntu 24.04: the same TeX Live 2023 packages the templates were tested with.
FROM ubuntu:24.04

# --no-install-recommends keeps the image small: only the LaTeX packages the templates use.
# Carlito, Caladea and Liberation have the same letter widths as Calibri, Cambria, Arial and
# Times New Roman, so a Word resume keeps its line breaks and page count.
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    texlive-xetex texlive-latex-recommended texlive-latex-extra texlive-fonts-recommended \
    fonts-texgyre lmodern python3 \
    libreoffice-writer-nogui fonts-crosextra-carlito fonts-crosextra-caladea fonts-liberation \
    fonts-roboto-unhinted fonts-inter fonts-open-sans fonts-lato fonts-ibm-plex fonts-montserrat \
    fonts-noto-core fonts-ebgaramond fontconfig \
  && rm -rf /var/lib/apt/lists/*

# The resume fonts Ubuntu has no package for, as static OTF files from their makers (SIL Open
# Font License). Pinned to one commit, so a rebuild gets the same files.
ARG SOURCE_SANS=https://raw.githubusercontent.com/adobe-fonts/source-sans/6ff242b93a9b863cbe55a27630e0d2d26bcc11de/OTF
ARG SOURCE_SERIF=https://raw.githubusercontent.com/adobe-fonts/source-serif/80d3f8894c09c937bebfa9011247d2e1c79fd6f4/OTF
ARG MERRIWEATHER=https://raw.githubusercontent.com/SorkinType/Merriweather/4481226b336843648b5b2ee64f75737f262ded15/fonts/otf
ADD ${SOURCE_SANS}/SourceSans3-Regular.otf ${SOURCE_SANS}/SourceSans3-Bold.otf \
    ${SOURCE_SANS}/SourceSans3-It.otf ${SOURCE_SANS}/SourceSans3-BoldIt.otf \
    ${SOURCE_SERIF}/SourceSerif4-Regular.otf ${SOURCE_SERIF}/SourceSerif4-Bold.otf \
    ${SOURCE_SERIF}/SourceSerif4-It.otf ${SOURCE_SERIF}/SourceSerif4-BoldIt.otf \
    ${MERRIWEATHER}/Merriweather-Regular.otf ${MERRIWEATHER}/Merriweather-Bold.otf \
    ${MERRIWEATHER}/Merriweather-Italic.otf ${MERRIWEATHER}/Merriweather-BoldItalic.otf \
    /usr/local/share/fonts/resume/
RUN chmod -R a+r /usr/local/share/fonts/resume && fc-cache -f

# Run as a normal user, not root.
RUN useradd --create-home renderer
USER renderer
WORKDIR /home/renderer
COPY server.py .

ENV PORT=8090
EXPOSE 8090
HEALTHCHECK --interval=30s --timeout=5s CMD python3 -c "import urllib.request; urllib.request.urlopen('http://localhost:8090/health')"
CMD ["python3", "server.py"]
