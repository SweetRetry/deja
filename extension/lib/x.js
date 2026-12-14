/**
 * X streams video in segments, but its public embed endpoint lists the complete
 * MP4 files of a post.
 */

function tweetToken(id) {
  return ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, "");
}

function posterKey(url) {
  try {
    return new URL(url).pathname.replace(/\.[^./]+$/, "");
  } catch {
    return null;
  }
}

/** The video in a post, or in the post it quotes, that shows this poster. */
export function matchTweetVideo(tweet, poster) {
  const key = posterKey(poster);
  if (!key) return null;
  for (const post of [tweet, tweet?.quoted_tweet]) {
    const media = post?.mediaDetails?.find((item) => item.video_info && posterKey(item.media_url_https) === key);
    if (!media) continue;
    const urls = media.video_info.variants
      .filter((variant) => variant.content_type === "video/mp4")
      .sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0))
      .map((variant) => variant.url);
    if (urls.length === 0) continue;
    const author = post.user.screen_name;
    const text = (post.text || "").replace(/https:\/\/t\.co\/\S+/g, "").trim();
    return { urls, source: `https://x.com/${author}/status/${post.id_str}`, title: text || `${author}-${post.id_str}` };
  }
  return null;
}

export async function findTweetVideo(tweetIds, poster) {
  for (const id of tweetIds) {
    try {
      const res = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=${tweetToken(id)}`, {
        credentials: "omit",
      });
      const found = res.ok ? matchTweetVideo(await res.json(), poster) : null;
      if (found) return found;
    } catch {
      // Deleted and restricted posts have no embed data.
    }
  }
  return null;
}
