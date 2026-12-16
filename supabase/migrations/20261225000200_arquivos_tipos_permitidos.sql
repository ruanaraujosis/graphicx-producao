-- Bucket "arquivos": só os tipos de conteúdo dos formatos aceitos pela tela de Arquivos
-- (a aplicação envia cada formato com o tipo da tabela em src/lib/files/content-types.ts).

update storage.buckets
   set allowed_mime_types = array[
     'application/pdf',
     'application/postscript',
     'application/vnd.corel-draw',
     'image/svg+xml',
     'image/png',
     'image/jpeg',
     'image/tiff',
     'image/vnd.adobe.photoshop',
     'image/webp',
     'application/zip'
   ]
 where id = 'arquivos';
