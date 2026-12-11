import React from 'react';
import { useResolvedUrl } from '../../hooks/useResolvedUrl';

export const ResolvedImage = React.memo(({ stored, ...props }: { stored?: string | null } & Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'>) => {
    const src = useResolvedUrl(stored);
    if (!src) return null;
    return <img src={src} {...props} />;
});
ResolvedImage.displayName = 'ResolvedImage';

export const ResolvedLink = React.memo(({ stored, children, ...props }: { stored?: string | null } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) => {
    const href = useResolvedUrl(stored);
    return <a href={href || undefined} {...props}>{children}</a>;
});
ResolvedLink.displayName = 'ResolvedLink';
