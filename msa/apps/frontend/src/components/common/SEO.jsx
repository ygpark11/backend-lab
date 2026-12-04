import { Helmet } from 'react-helmet-async';

const DEFAULT_TITLE = 'PS Tracker - 플레이스테이션 최저가 추적 및 세일 분석';
const DEFAULT_DESC = 'PlayStation Store 한국 스토어 게임 가격을 매일 추적해 역대 최저가, 가격 신호등, 할인 방어력과 세일 분석 노트를 제공합니다.';
const DEFAULT_IMAGE = 'https://ps-signal.com/icon-512.png';
const DEFAULT_URL = 'https://ps-signal.com/';

const SEO = ({ title, description, image, url, type = 'website', noindex = false, jsonLd = null }) => {
    const pageTitle = title ? `${title} | PS Tracker` : DEFAULT_TITLE;
    const pageDesc = description || DEFAULT_DESC;
    const pageImage = image || DEFAULT_IMAGE;
    const pageUrl = url || DEFAULT_URL;

    return (
        <Helmet>
            {/* 1. 기본 메타 태그 */}
            <title>{pageTitle}</title>
            <meta name="description" content={pageDesc} />
            {noindex ? (
                <meta name="robots" content="noindex, follow" />
            ) : (
                <link rel="canonical" href={pageUrl} />
            )}

            {/* 2. Open Graph (카카오톡, 페이스북, 디스코드 공유 시) */}
            <meta property="og:type" content={type} />
            <meta property="og:url" content={pageUrl} />
            <meta property="og:title" content={pageTitle} />
            <meta property="og:description" content={pageDesc} />
            <meta property="og:image" content={pageImage} />
            <meta property="og:site_name" content="PS Tracker" />

            {/* 3. Twitter Card (트위터 공유 시) */}
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:title" content={pageTitle} />
            <meta name="twitter:description" content={pageDesc} />
            <meta name="twitter:image" content={pageImage} />

            {/* 4. 구조화 데이터 (JSON-LD) */}
            {jsonLd && (
                <script type="application/ld+json">
                    {JSON.stringify(jsonLd)}
                </script>
            )}
        </Helmet>
    );
};

export default SEO;
