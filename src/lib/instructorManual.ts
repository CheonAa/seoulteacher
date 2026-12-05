export const INSTRUCTOR_MANUAL_SETTING_KEY = 'INSTRUCTOR_MANUAL_CONFIG';

export interface ManualStepItem {
    title: string;
    description: string;
}

export interface ManualSection {
    id: string; // e.g. 'dashboard', 'attendance', 'attendance_remaining', 'scanner', 'students', 'consultations', 'shuttles', 'notices', 'courses', 'billing'
    menuKey?: string;
    badge: string;
    title: string;
    subtitle: string;
    steps: ManualStepItem[];
    tips: string[];
}

export interface ManualFaqItem {
    id: string;
    question: string;
    answer: string;
}

export interface InstructorManualData {
    manualTitle: string;
    manualSubtitle: string;
    updatedAt?: string;
    academyRules: {
        visible: boolean;
        title: string;
        items: string[];
    };
    sections: ManualSection[];
    faqs: ManualFaqItem[];
}

export const DEFAULT_INSTRUCTOR_MANUAL: InstructorManualData = {
    manualTitle: '서울학원 CMS 강사 업무 매뉴얼',
    manualSubtitle:
        '일별 출결 체크, 잔여 회차 확인, 담당 학생·상담 관리, 차량 시간표 등 강사 핵심 업무 가이드입니다.',
    academyRules: {
        visible: true,
        title: '📌 서울학원 강사 필수 운영 수칙 (대표원장 안내)',
        items: [
            '모든 수업 출결은 수업 종료 직후 당일 기준으로 체크해 주세요. (출결 대시보드 및 학생 상세 출결 달력이 서로 실시간 연동되며 잔여 회차가 즉시 반영됩니다.)',
            '학생이 새로 등록하거나 새 회차를 시작할 때는 [잔여 N회] 배지 또는 [기준입력] 버튼을 눌러 [강의 시작일]과 [시작 잔여 회차]를 직접 입력해 주세요. 해당 시작일부터 다시 카운트가 시작됩니다.',
            '학생의 잔여 회차가 노란색(잔여 1회) 또는 빨간색(0회 이하)으로 표시되면 행정실 또는 원장님께 공유해 주세요.',
            '학부모님과 통화하거나 대면 상담한 주요 내용은 반드시 [학생 관리 → 학생 이름 클릭 → 학생 상담 기록]에 남겨 주세요.'
        ]
    },
    sections: [
        {
            id: 'dashboard',
            menuKey: 'dashboard',
            badge: '기본 화면',
            title: '메인 대시보드 & 권한 배지 보는 법',
            subtitle:
                '로그인 직후 오늘의 수업·출결 요약, 담당 수강생 잔여 회차, 공지사항, 차량 일정을 한눈에 확인합니다.',
            steps: [
                {
                    title: '요약 카드 & 바로가기 활용',
                    description:
                        '상단 요약 카드에서 내 담당 수강생 수, 당월 누적 수업 횟수, 최근 공지사항을 확인하고 카드를 클릭해 해당 메뉴로 바로 이동할 수 있습니다.'
                },
                {
                    title: '수강생 잔여 회차 요약 보드 확인',
                    description:
                        '대시보드 내 수강생 보드에서 과목별 시작일과 현재 남은 수업 회차(잔여 N회)를 즉시 점검할 수 있습니다.'
                },
                {
                    title: '보기 전용 vs 편집 가능 권한 구분',
                    description:
                        '좌측 메뉴 옆에 [보기] 배지가 있거나 상단에 [보기 전용 권한] 안내가 뜨는 메뉴는 열람·다운로드만 가능하며, 등록·수정이 필요한 경우 대표원장님께 권한을 요청할 수 있습니다.'
                }
            ],
            tips: [
                '좌측 메뉴 구성과 대시보드 위젯은 대표원장님의 권한 설정에 따라 필요한 항목만 깔끔하게 표시됩니다.'
            ]
        },
        {
            id: 'attendance',
            menuKey: 'attendance',
            badge: '핵심 업무 1',
            title: '일별 출결 체크 (월간 · 주간 출석부)',
            subtitle:
                '시간대 입력 없이 하루(날짜) 단위로 클릭 한 번에 출석·결석·공결을 기록하고 수정합니다.',
            steps: [
                {
                    title: '월간(1일~말일) / 주간(월~일) 보기 전환',
                    description:
                        '출결 대시보드 우측 상단에서 [월간] 또는 [주간] 모드를 선택하고 화살표(◀ ▶)나 연월 선택기로 조회 기간을 이동합니다.'
                },
                {
                    title: '날짜 칸 클릭으로 하루 단위 즉시 체크',
                    description:
                        '학생 행의 날짜 칸을 클릭하면 기본적으로 [◯ 출석 → ✕ 결석 → △ 공결 → 미체크(·)] 순서로 즉시 저장됩니다. 특정 상태만 빠르게 찍으려면 상단 [클릭 도구]에서 원하는 버튼을 먼저 선택한 뒤 날짜 칸을 클릭하세요.'
                },
                {
                    title: '일별 일괄 출결 체크 활용',
                    description:
                        '우측 상단 [일별 일괄 출결 체크] 버튼을 누르면 특정 날짜를 지정해 내 담당 수강생 여러 명의 출결을 한 화면에서 일괄 등록할 수 있습니다.'
                }
            ],
            tips: [
                '같은 날짜에 중복 입력되지 않도록 하루 1건 기준으로 자동 관리됩니다.',
                '잘못 클릭한 날짜 칸은 [지우기] 도구를 선택해 클릭하거나 순환 클릭하면 즉시 초기화됩니다.'
            ]
        },
        {
            id: 'attendance_remaining',
            menuKey: 'attendance',
            badge: '핵심 업무 2',
            title: '강의 시작일 & 잔여 회차 수동 입력 · 배지 기준',
            subtitle:
                '강사가 직접 강의 시작일과 잔여 회차를 입력하면 그때부터 새로 회차가 시작되며, 이후 출결 체크 시 실시간으로 차감됩니다.',
            steps: [
                {
                    title: '강의 시작일 · 잔여 회차 수동 입력 (새로 시작)',
                    description:
                        '출결 대시보드의 [잔여 N회] 배지 클릭, 학생 관리의 [기준입력] 버튼, 또는 학생 상세 화면에서 [강의 시작일]과 [시작 잔여 회차]를 입력 후 저장하면 해당 시작일부터 입력한 회차로 새롭게 시작됩니다. (시작일 이전 출결은 차감되지 않으며, 시작일 당일 및 이후 출석 시 1회씩 자동 차감)'
                },
                {
                    title: '초록색 (2회 이상) · 노란색 (1회) · 빨간색 (0회 이하)',
                    description:
                        '초록색은 여유 회차 보유, 노란색(잔여 1회)은 다음 1회 출석 시 소진 예정(재등록 안내 시점), 빨간색(0회 이하)은 회차 소진 또는 미납 추가 출석 상태를 의미합니다.'
                }
            ],
            tips: [
                '출결 대시보드에서 체크하든 학생 상세의 [일별 출결 달력]에서 체크하든 양쪽 화면과 잔여 회차가 즉시 동기화됩니다.'
            ]
        },
        {
            id: 'scanner',
            menuKey: 'scanner',
            badge: '등원 체크',
            title: 'QR 출석 스캐너 & 휴대폰 뒷번호 출석',
            subtitle:
                '교실 태블릿이나 스마트폰으로 학생의 등원 출석을 빠르게 처리합니다.',
            steps: [
                {
                    title: 'QR 스캔 모드',
                    description:
                        '[QR 출석 스캐너] 메뉴에서 카메라 영역에 학생의 출결 QR코드를 비추면 학생 정보가 조회되며, 오늘 수강할 과목을 누르면 출석이 완료됩니다.'
                },
                {
                    title: '번호 입력 모드 (QR 미지참 시)',
                    description:
                        '상단 탭에서 [번호 입력]을 선택한 뒤 학생 전화번호 뒷 4자리를 입력하고 [학생 조회]를 누릅니다. 동명이인·형제가 함께 뜨면 본인 이름을 선택한 뒤 수강 과목을 클릭하세요.'
                }
            ],
            tips: [
                '학생의 QR코드가 필요한 경우 [학생 관리] 목록에서 QR 아이콘을 눌러 화면을 캡처해 학생·학부모에게 전달할 수 있습니다.'
            ]
        },
        {
            id: 'students',
            menuKey: 'students',
            badge: '학생 관리',
            title: '담당 학생 조회 · 신규 등록 · 정보 수정',
            subtitle:
                '본인이 담당하는 수강생의 학교·학년·연락처·수강 과목·입금자명 및 출결 달력을 관리합니다.',
            steps: [
                {
                    title: '담당 학생 검색 및 QR코드 확인',
                    description:
                        '학생 이름 또는 학교명으로 빠르게 검색할 수 있으며, 우측 [QR 아이콘]을 클릭하면 해당 학생 전용 출결 QR코드를 바로 띄울 수 있습니다.'
                },
                {
                    title: '신규 학생 및 수강 과목 등록',
                    description:
                        '우측 상단 [신규 학생 등록]에서 학생 인적사항, 학부모 연락처, 차량 탑승 여부/탑승지, 수강 과목·1회 수강료·월 목표 회차를 입력합니다. (강사 계정으로 등록 시 담당 강사는 본인으로 자동 지정됩니다.)'
                },
                {
                    title: '학생 상세 페이지 & 일별 출결 달력',
                    description:
                        '목록에서 학생 이름을 클릭하면 과목별 수강 시작일·이번 달 납부 현황·현재 잔여 회차와 함께 월별 [일별 출결 달력]을 한눈에 볼 수 있습니다.'
                }
            ],
            tips: [
                '학생 삭제는 오삭제 방지를 위해 대표원장 및 관리자 권한에서만 수행됩니다.'
            ]
        },
        {
            id: 'consultations',
            menuKey: 'students',
            badge: '상담 일지',
            title: '학생 · 학부모 상담 기록 남기기',
            subtitle:
                '학생 상세 화면에서 학습 진도, 성적 변화, 학부모 요청 사항을 일자별로 기록·공유합니다.',
            steps: [
                {
                    title: '상담 기록 화면 열기',
                    description:
                        '[학생 관리]에서 학생 이름을 클릭해 상세 정보 화면으로 이동한 뒤 우측 하단의 [학생 상담 기록] 보드를 확인합니다.'
                },
                {
                    title: '새 상담 내용 작성 및 저장',
                    description:
                        '상담 일자를 선택하고 상담 내용을 구체적으로 작성한 뒤 [상담 기록 저장]을 누르면 타임라인에 작성자 이름과 함께 누적 기록됩니다.'
                }
            ],
            tips: [
                '본인이 작성한 상담 기록은 우측 휴지통 아이콘으로 삭제할 수 있으며, 학원 내 원장님·관리자와 학생 상황을 원활히 공유하는 데 활용됩니다.'
            ]
        },
        {
            id: 'shuttles',
            menuKey: 'shuttles',
            badge: '차량 운행',
            title: '셔틀 차량 시간표 조회 & A4 인쇄',
            subtitle:
                '호차별·요일별 등원(Pick-Up) 및 하원(Drop-Off) 탑승 시간, 정류장, 탑승 학생을 확인합니다.',
            steps: [
                {
                    title: '호차 및 조회 일자 선택',
                    description:
                        '상단에서 [1호 차량 / 3호 차량 / 5호 차량 / 기타 차량]을 선택하고 날짜를 지정하면 해당 요일의 라운드별 승·하차 시간표가 표시됩니다.'
                },
                {
                    title: '강사별 색상 구분 & A4 가로 인쇄',
                    description:
                        '탑승 학생 이름표는 담당 강사별 지정 색상으로 구분되며, [A4 가로 인쇄형 보기] 버튼을 누르면 해당 요일 전체 차량 시간표를 한 장으로 깔끔하게 인쇄할 수 있습니다.'
                }
            ],
            tips: [
                '학생의 차량 탑승지 변경이 필요한 경우 행정실/관리자에게 노선 시간표 반영을 요청해 주세요.'
            ]
        },
        {
            id: 'notices',
            menuKey: 'notices',
            badge: '학원 소통',
            title: '학원 공지사항 확인',
            subtitle:
                '학사 일정, 시험 대비 안내, 휴원일 및 원내 주요 전달 사항을 확인합니다.',
            steps: [
                {
                    title: '필독 공지 및 첨부 자료 열람',
                    description:
                        '[필독] 배지가 표시된 상단 고정 공지를 우선 확인하며, 게시글 클릭 시 상세 본문과 첨부파일 다운로드·외부 링크를 확인할 수 있습니다.'
                }
            ],
            tips: [
                '대표원장님이 공지사항 편집 권한을 부여한 경우 우측 상단 [글쓰기] 버튼으로 직접 공지를 등록할 수 있습니다.'
            ]
        },
        {
            id: 'courses',
            menuKey: 'courses',
            badge: '온라인 강의',
            title: '온라인 과정 & 커리큘럼 관리',
            subtitle:
                '수강생 대상 온라인 단과 강좌, 보강 영상 및 강의 자료를 개설하고 수강생을 배정합니다.',
            steps: [
                {
                    title: '새 온라인 과정 개설',
                    description:
                        '[온라인 과정 관리] 우측 상단 [새 과정 개설] 버튼을 눌러 강좌 제목, 한 줄 소개, 대표 썸네일을 입력해 과정을 생성합니다.'
                },
                {
                    title: '커리큘럼 편집 및 수강생 배정',
                    description:
                        '생성된 강좌 카드 하단의 연필 아이콘(커리큘럼 편집)에서 챕터·강의를 구성하고, 사람 아이콘(수강생 명단 관리)에서 수강할 학생을 체크해 배정합니다.'
                }
            ],
            tips: [
                '배정된 학생은 학생용 [나의 강의실]에서 해당 강의를 시청하고 진도율을 관리할 수 있습니다.'
            ]
        },
        {
            id: 'billing',
            menuKey: 'billing',
            badge: '수납·회차 참고',
            title: '수강료 · 출결 회차 및 미납 현황 확인',
            subtitle:
                '수강료 관리 열람 권한이 활성화된 경우 월별 이월·목표·출석·잔여 회차와 납부 상태를 조회합니다.',
            steps: [
                {
                    title: '월별 청구 및 회차 정산표 조회',
                    description:
                        '[청구 · 납부 및 잔여 회차 정산] 탭에서 수강생별 전월 이월 + 당월 목표 - 당월 출석 = 실질 잔여 회차와 출결 일자를 대조해 볼 수 있습니다.'
                },
                {
                    title: '미납 내역 및 잔여회차 현황 필터',
                    description:
                        '[수강생별 잔여회차 현황] 탭에서 잔여 1회 이하 학생만 모아 보거나 [엑셀 다운로드]로 현황표를 저장할 수 있습니다.'
                }
            ],
            tips: [
                '신한은행 입금 엑셀 업로드 및 수동 입금 매칭은 편집 권한이 있는 관리자·대표원장 화면에서 처리됩니다.'
            ]
        }
    ],
    faqs: [
        {
            id: 'faq-1',
            question: '출결 날짜 칸을 실수로 잘못 클릭했어요. 어떻게 취소하거나 수정하나요?',
            answer:
                '출결 대시보드에서 해당 날짜 칸을 다시 클릭해 원하는 상태(◯ 출석 / ✕ 결석 / △ 공결)로 바꾸거나, 상단 클릭 도구에서 [지우기]를 선택한 뒤 클릭하면 즉시 미체크 상태로 되돌아가며 잔여 회차도 자동 복원됩니다.'
        },
        {
            id: 'faq-2',
            question: '학생의 강의 시작일이나 잔여 회차를 새로 입력해 그때부터 다시 시작하고 싶어요.',
            answer:
                '[출결 대시보드]에서 학생 이름 옆의 [잔여 N회] 배지를 클릭하거나, [학생 관리]의 [기준입력] 버튼 또는 학생 상세 페이지의 [강의 시작일 · 잔여 회차 수동 설정]에서 원하는 강의 시작일과 시작 잔여 회차를 입력 후 저장하세요. 지정한 시작일부터 해당 회차로 새롭게 다시 시작되며, 시작일 이후 출석 체크분부터 1회씩 자동 차감됩니다.'
        },
        {
            id: 'faq-3',
            question: '왼쪽 메뉴 옆에 [보기]라고 적혀 있고 등록·수정·저장 버튼이 안 보여요.',
            answer:
                '대표원장님이 해당 메뉴를 [보기 전용] 권한으로 설정한 상태입니다. 데이터 조회 및 엑셀 다운로드는 자유롭게 가능하며, 직접 입력이나 편집이 필요하시면 대표원장님께 [편집] 권한 체크를 요청해 주세요.'
        },
        {
            id: 'faq-4',
            question: '학생이 QR코드를 안 가져왔을 때는 어떻게 출석 처리하나요?',
            answer:
                '[QR 출석 스캐너] 상단에서 [번호 입력] 탭으로 전환해 학생 휴대폰 번호 뒷 4자리로 출석 체크하거나, [출결 대시보드]에서 오늘 날짜 칸을 직접 클릭해 출석 처리하시면 동일하게 반영됩니다.'
        }
    ]
};

export function cloneDefaultInstructorManual(): InstructorManualData {
    return JSON.parse(JSON.stringify(DEFAULT_INSTRUCTOR_MANUAL));
}

export function parseInstructorManualConfig(rawJson?: string | null): InstructorManualData {
    if (!rawJson) {
        return cloneDefaultInstructorManual();
    }

    try {
        const parsed = JSON.parse(rawJson);
        if (!parsed || typeof parsed !== 'object') {
            return cloneDefaultInstructorManual();
        }

        const fallback = cloneDefaultInstructorManual();

        const manualTitle =
            typeof parsed.manualTitle === 'string' && parsed.manualTitle.trim()
                ? parsed.manualTitle.trim()
                : fallback.manualTitle;

        const manualSubtitle =
            typeof parsed.manualSubtitle === 'string' && parsed.manualSubtitle.trim()
                ? parsed.manualSubtitle.trim()
                : fallback.manualSubtitle;

        const academyRules =
            parsed.academyRules && typeof parsed.academyRules === 'object'
                ? {
                      visible:
                          typeof parsed.academyRules.visible === 'boolean'
                              ? parsed.academyRules.visible
                              : fallback.academyRules.visible,
                      title:
                          typeof parsed.academyRules.title === 'string' &&
                          parsed.academyRules.title.trim()
                              ? parsed.academyRules.title.trim()
                              : fallback.academyRules.title,
                      items: Array.isArray(parsed.academyRules.items)
                          ? parsed.academyRules.items
                                .map((x: unknown) => String(x || '').trim())
                                .filter(Boolean)
                          : fallback.academyRules.items
                  }
                : fallback.academyRules;

        // 급여 명세서(payroll) 관련 섹션은 요구사항에 따라 제외 필터링
        const sections: ManualSection[] = Array.isArray(parsed.sections)
            ? parsed.sections
                  .filter(
                      (s: any) =>
                          s &&
                          typeof s.id === 'string' &&
                          !s.id.includes('payroll') &&
                          s.menuKey !== 'instructor_payroll' &&
                          s.menuKey !== 'owner_payroll'
                  )
                  .map((s: any) => ({
                      id: String(s.id),
                      menuKey: s.menuKey ? String(s.menuKey) : undefined,
                      badge: String(s.badge || '안내'),
                      title: String(s.title || ''),
                      subtitle: String(s.subtitle || ''),
                      steps: Array.isArray(s.steps)
                          ? s.steps
                                .map((st: any) => ({
                                    title: String(st?.title || '').trim(),
                                    description: String(st?.description || '').trim()
                                }))
                                .filter((st: ManualStepItem) => st.title || st.description)
                          : [],
                      tips: Array.isArray(s.tips)
                          ? s.tips.map((t: unknown) => String(t || '').trim()).filter(Boolean)
                          : []
                  }))
                  .filter((s: ManualSection) => s.title)
            : fallback.sections;

        const faqs: ManualFaqItem[] = Array.isArray(parsed.faqs)
            ? parsed.faqs
                  .map((f: any, idx: number) => ({
                      id: String(f?.id || `faq-${idx + 1}`),
                      question: String(f?.question || '').trim(),
                      answer: String(f?.answer || '').trim()
                  }))
                  .filter((f: ManualFaqItem) => f.question && f.answer)
            : fallback.faqs;

        return {
            manualTitle,
            manualSubtitle,
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : undefined,
            academyRules,
            sections: sections.length > 0 ? sections : fallback.sections,
            faqs
        };
    } catch {
        return cloneDefaultInstructorManual();
    }
}

export function serializeInstructorManualConfig(data: InstructorManualData): string {
    return JSON.stringify({
        ...data,
        updatedAt: new Date().toISOString()
    });
}
