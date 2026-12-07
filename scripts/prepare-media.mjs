import { imageSizeFromFile } from 'image-size/fromFile';

const dimensions = new Map();
const gallerySizes = 'auto, (max-width: 767px) calc(100vw - 20px), (max-width: 1024px) calc(50vw - 20px), calc(100vw / 3 - 20px)';

function intrinsicSize(path) {
  if (!dimensions.has(path)) {
    dimensions.set(path, imageSizeFromFile('public' + path).catch(() => null));
  }
  return dimensions.get(path);
}

export async function prepareMedia($, page) {
  const eager = new Set($('header .header-inner img').toArray());
  if (page.name === 'home') {
    $('.layout-element-561c2c0 img, .layout-element-0773f90 img').each((_, image) => eager.add(image));
  }
  if (page.name === 'portfolio' || page.name.startsWith('services--')) {
    $('#content img').slice(0, 3).each((_, image) => eager.add(image));
  }

  await Promise.all($('img').toArray().map(async element => {
    const image = $(element);
    const source = image.attr('src');
    if (!source?.startsWith('/assets/images/')) return;
    const critical = eager.has(element);
    image.attr('loading', critical ? 'eager' : 'lazy');
    if (!critical) image.attr('decoding', 'async');
    if (image.closest('.premium-gallery-item').length && image.attr('srcset')) {
      image.attr('sizes', critical ? gallerySizes.slice(6) : gallerySizes);
    }
    if (critical && image.closest('header, .layout-element-561c2c0').length) {
      image.attr('fetchpriority', 'high');
    }
    if (image.attr('width') || image.attr('height')) return;
    const size = await intrinsicSize(source);
    if (!size?.width || !size?.height) return;
    const rotated = size.orientation >= 5 && size.orientation <= 8;
    image.attr({ width: rotated ? size.height : size.width, height: rotated ? size.width : size.height });
  }));

  $('.layout-element-9635ea7, .layout-element-86ff91a, .layout-element-6628746, .layout-element-5dde577, .layout-element-9e017df, .layout-element-03fc695, .layout-element-e3ff868')
    .attr('data-deferred-background', '');

  $('.large-video-playing video').each((_, element) => {
    const video = $(element);
    video.attr({ preload: 'none', width: '3840', height: '2160', 'data-deferred-video': '' });
    video.removeAttr('autoplay');
    video.find('source[src]').addBack('[src]').each((_, media) => {
      const item = $(media);
      item.attr('data-video-src', item.attr('src')).removeAttr('src');
    });
  });
}
