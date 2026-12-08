// Only literal interface copy is translated. Interpolated data and test content stay untouched.
const pairs = [
 ["Chưa xác nhận được đăng nhập. Vui lòng thử lại.", "We could not confirm your sign-in. Please try again."],
 ["Kiểm tra kết nối mạng rồi thử lại.", "Check your internet connection and try again."],
 ["Có lỗi xảy ra. Hãy thử lại.", "Something went wrong. Please try again."],
 ["Chưa mở được tài khoản và kết quả. Hãy thử lại sau.", "Accounts and results are temporarily unavailable. Please try again later."],
 ["Đã lưu trên máy này. Kết nối mạng để lưu tiến độ.", "Saved here. Reconnect to save your progress."],
 ["Chưa xem được nhận xét bài viết. Bài của bạn đã được lưu.", "Writing feedback is not available right now. Your writing is saved."],
 ["Bạn đã tô","You have coloured"],
 ["vật. Chọn Erase rồi chạm vào một vật để xóa trước khi tô vật khác.","objects. Erase one to change it."],
 ["Audio Listening của đề này đang chờ bổ sung.","The Listening audio for this test is awaiting upload."],
 ["Chưa có audio","Audio pending"],
 ["Lớp đang hoạt động có tên này đã tồn tại.","An active class with this name already exists."],
 ["Vui lòng chọn lớp đang hoạt động khác.","Choose another active class."],
 ["Vui lòng nhập tên lớp.","Enter a class name."],
 ["Khôi phục lớp trước khi sửa.","Restore this class before editing it."],
 ["Học viên không còn ở lớp nguồn.","This learner is no longer in the source class."],

 ["Vui lòng chọn ngày và giờ nộp bài trong tương lai.","Choose a due date and time in the future."],
 ["Lớp này chưa được phân công cho bạn.","This class is not assigned to you."],
 ["Bạn chưa được xếp vào lớp này.","You are not enrolled in this class."],
 ["Bài giao này đã được hủy.","This assignment has been cancelled."],
 ["Vui lòng chọn giáo viên đang hoạt động.","Choose an active teacher."],
 ["Không tìm thấy bài được giao.","Assignment not found."],
 ["Không tìm thấy lớp học.","Class not found."],
 ["Đề đã được cập nhật. Vui lòng liên hệ giáo viên.","This test has been updated. Please contact your teacher."],
["Chơi Vocab miễn phí, không cần tài khoản","Play Vocab free — no account needed"],
 [
  "Tổng quan",
  "Overview"
 ],
 [
  "Không gian học tập",
  "Your learning space"
 ],
 [
  "Luyện tập",
  "Practice"
 ],
 [
  "Luyện thi Cambridge",
  "Cambridge tests"
 ],
 [
  "Kết quả luyện thi",
  "Practice results"
 ],
 [
  "Kết quả của bạn",
  "My results"
 ],
 [
  "Bảng xếp hạng",
  "Leaderboard"
 ],
 [
  "Quản lý học tập",
  "Learning management"
 ],
 [
  "Quản lý",
  "Management"
 ],
 [
  "Đăng nhập",
  "Sign in"
 ],
 [
  "Đăng xuất",
  "Sign out"
 ],
 [
  "Đến nội dung chính",
  "Skip to content"
 ],
 [
  "Mở điều hướng",
  "Open navigation"
 ],
 [
  "Đóng điều hướng",
  "Close navigation"
 ],
 [
  "Menu tài khoản",
  "Account menu"
 ],
 [
  "Gợi ý chọn cấp độ",
  "Choose a level"
 ],
 [
  "Mỗi lần thử, thêm tự tin.",
  "One test at a time."
 ],
 [
  "Bắt đầu từ cấp độ phù hợp với bạn.",
  "Start at the level that suits you."
 ],
 [
  "Chào bạn đến WeWIN",
  "Welcome to WeWIN"
 ],
 [
  "Luyện thi Cambridge",
  "Cambridge practice"
 ],
 [
  "Tổng quan học tập",
  "Learning overview"
 ],
 [
  "đã hoàn thành",
  "completed"
 ],
 [
  "đề luyện",
  "practice tests"
 ],
 [
  "đề đã nộp",
  "submitted tests"
 ],
 [
  "đề",
  "tests"
 ],
 [
  "cấp độ",
  "levels"
 ],
 [
  "Thư viện đề luyện Cambridge",
  "Cambridge practice library"
 ],
 [
  "Cùng luyện tập, ",
  "Let's practise, "
 ],
 [
  "Hôm nay, bạn muốn thử sức ở đâu?",
  "What would you like to practise today?"
 ],
 [
  "Mỗi lần thử là một cơ hội để tự tin hơn.",
  "Every attempt is a chance to grow in confidence."
 ],
 [
  "Bốn cấp độ, một hành trình",
  "Four levels, one journey"
 ],
 [
  "Chọn cấp độ của bạn",
  "Choose your level"
 ],
 [
  "Chưa biết chọn cấp độ?",
  "Need help choosing a level?"
 ],
 [
  "Sẵn sàng khi bạn sẵn sàng",
  "Ready when you are"
 ],
 [
  "Chọn một đề. Bắt đầu thôi.",
  "Choose a test. Let's begin."
 ],
 [
  "Tất cả",
  "All"
 ],
 [
  "Tìm tên hoặc số đề",
  "Search by test name or number"
 ],
 [
  "Danh sách đề",
  "Practice tests"
 ],
 [
  "Lọc cấp độ",
  "Filter by level"
 ],
 [
  "Hỗ trợ luyện tập",
  "Practice support"
 ],
 [
  "Chưa tìm thấy đề phù hợp",
  "No matching tests found"
 ],
 [
  "Thử tên đề, số đề hoặc một cấp độ khác.",
  "Try another test name, number or level."
 ],
 [
  "Xóa bộ lọc",
  "Clear filters"
 ],
 [
  "Xem thêm ",
  "Show more "
 ],
 [
  " trên ",
  " across "
 ],
 [
  "Xem kết quả",
  "View results"
 ],
 [
  "Tiếp tục",
  "Continue"
 ],
 [
  "Làm bài",
  "Start test"
 ],
 [
  "Chọn ",
  "Choose "
 ],
 [
  "Khám phá",
  "Explore"
 ],
 [
  "Đang chọn",
  "Selected"
 ],
 [
  "Đã nộp bài",
  "Submitted"
 ],
 [
  "Đã nộp",
  "Submitted"
 ],
 [
  "Đang làm",
  "In progress"
 ],
 [
  "Bài nháp",
  "Draft"
 ],
 [
  "Những bước đầu thật tự tin.",
  "Confident first steps."
 ],
 [
  "Thử sức, khám phá, tiến xa hơn.",
  "Explore, practise and go further."
 ],
 [
  "Sẵn sàng cho thử thách mới.",
  "Ready for a new challenge."
 ],
 [
  "Bài đang làm",
  "Tests in progress"
 ],
 [
  "Bài đã nộp",
  "Submitted attempts"
 ],
 [
  "Đề đã hoàn thành",
  "Completed tests"
 ],
 [
  "Điểm cao nhất",
  "Highest score"
 ],
 [
  "Tiếp tục khi bạn sẵn sàng",
  "Continue when you're ready"
 ],
 [
  "Không tính bài luyện lại",
  "Retakes are not counted"
 ],
 [
  "Sau khi nộp bài đầu tiên",
  "After your first submission"
 ],
 [
  "Thang điểm luyện tập /100",
  "Practice score out of 100"
 ],
 [
  "Chưa tải được dữ liệu",
  "Unable to load data"
 ],
 [
  "Tiến độ luyện đề",
  "Practice progress"
 ],
 [
  "Mỗi đề đã nộp là một bước tiến.",
  "Every submitted test is a step forward."
 ],
 [
  "Nộp bài đầu tiên để xem tiến độ tại đây.",
  "Submit your first test to see your progress here."
 ],
 [
  "Chưa tải được kết quả. Thử tải lại bên dưới.",
  "Results could not be loaded. Please try again below."
 ],
 [
  "Tải lại kết quả",
  "Reload results"
 ],
 [
  "Đăng nhập tài khoản học viên",
  "Sign in with a student account"
 ],
 [
  "chưa tải",
  "not loaded"
 ],
 [
  "Sẵn sàng làm bài?",
  "Ready to begin?"
 ],
 [
  "Chọn đúng cấp độ",
  "Choose the right level"
 ],
 [
  "Theo chương trình bé đang học.",
  "Follow your child's current level."
 ],
 [
  "Chuẩn bị tai nghe",
  "Prepare your headphones"
 ],
 [
  "Nghe rõ, tập trung hơn.",
  "Listen clearly and stay focused."
 ],
 [
  "Nộp bài, xem kết quả",
  "Submit and view results"
 ],
 [
  "Đọc lại những câu cần luyện thêm.",
  "Review the questions that need more practice."
 ],
 [
  "Cần gợi ý chọn cấp độ?",
  "Need help choosing a level?"
 ],
 [
  "Kết quả gần nhất",
  "Latest result"
 ],
 [
  "Bài làm đã nộp sẽ xuất hiện ở đây. Hãy bắt đầu với một đề phù hợp.",
  "Your submitted results will appear here. Start with a test that suits you."
 ],
 [
  "Kết quả chưa tải được. Bạn có thể tải lại ở mục tiến độ.",
  "Results could not be loaded. Try again in the progress section."
 ],
 [
  "Cùng Win chinh phục Cambridge",
  "Practise Cambridge with Win"
 ],
 [
  "Sẵn sàng tiếp tục<br>thử thách của bạn?",
  "Ready to continue<br>your challenge?"
 ],
 [
  "Tự tin hơn,<br>qua từng bài luyện.",
  "Build confidence,<br>one test at a time."
 ],
 [
  "Sẵn sàng thử sức?<br><em>Cùng Win bắt đầu.</em>",
  "Ready for a challenge?<br><em>Let's begin with Win.</em>"
 ],
 [
  "Luyện Reading & Listening cùng Starters, Movers, Flyers và KET. Chọn cấp độ, bắt đầu theo nhịp của bạn.",
  "Practise Reading & Listening with Starters, Movers, Flyers and KET. Choose a level and learn at your own pace."
 ],
 [
  "Tiếp tục bài đang làm ",
  "Continue your test "
 ],
 [
  "Chọn đề luyện tập",
  "Choose a practice test"
 ],
 [
  "Audio từng phần",
  "Audio for each part"
 ],
 [
  "Kết quả ngay",
  "Instant results"
 ],
 [
  "Không gian luyện thi Cambridge",
  "Your Cambridge practice space"
 ],
 [
  "Xin chào, ",
  "Hello, "
 ],
 [
  "Chào mừng bạn đến WeWIN.",
  "Welcome to WeWIN."
 ],
 [
  "Hôm nay, mình thử sức với một đề nhé.",
  "Ready to try a practice test today?"
 ],
 [
  "Chọn cấp độ phù hợp",
  "Choose the right level"
 ],
 [
  "Hành trình Cambridge của bạn",
  "Your Cambridge journey"
 ],
 [
  "Xem tất cả đề ",
  "View all tests "
 ],
 [
  "Bài làm của bạn",
  "Your attempts"
 ],
 [
  "Lịch sử & kết quả",
  "History & results"
 ],
 [
  "Làm mới",
  "Refresh"
 ],
 [
  "Chưa tải được bài làm",
  "Unable to load attempts"
 ],
 [
  "Bài làm vẫn được giữ. Thử làm mới để kết nối lại.",
  "Your answers are saved. Refresh to reconnect."
 ],
 [
  "Thử lại",
  "Try again"
 ],
 [
  "Xem điểm, đọc lại đáp án và tiếp tục các bài đang làm.",
  "View scores, review answers and resume tests in progress."
 ],
 [
  "Chưa tải được bài làm. Vui lòng thử làm mới.",
  "Unable to load attempts. Please refresh."
 ],
 [
  "Hành trình bắt đầu từ bài đầu tiên",
  "Your journey starts with the first test"
 ],
 [
  "Chọn một đề phù hợp. Bài làm sẽ được lưu theo tài khoản của bạn.",
  "Choose a test. Your work will be saved to your account."
 ],
 [
  "Bắt đầu với một đề. Bạn có thể xem kết quả sau khi nộp bài.",
  "Start a test and view the results after submitting."
 ],
 [
  "Chọn đề luyện tập",
  "Choose a practice test"
 ],
 [
  "Tài liệu luyện tập WeWIN · Không phải đề thi chính thức Cambridge",
  "WeWIN practice material · Not an official Cambridge exam"
 ],
 [
  "Đăng nhập WeWIN",
  "Sign in to WeWIN"
 ],
 [
  "Tài khoản do Admin WeWIN cấp. Guest có thể tiếp tục điền form phụ huynh.",
  "Use your WeWIN account, or continue with parent registration."
 ],
 [
  "Tài khoản",
  "Account"
 ],
 [
  "Mật khẩu",
  "Password"
 ],
 [
  "Đóng",
  "Close"
 ],
 [
  "Đã hiểu",
  "Got it"
 ],
 [
  "Bắt đầu với từ vựng quen thuộc và câu đơn giản.",
  "Start with familiar words and simple sentences."
 ],
 [
  "Luyện thêm với đoạn văn và bài nghe dài hơn.",
  "Practise with longer texts and recordings."
 ],
 [
  "Thử sức với nội dung nhiều chi tiết và bài viết mở.",
  "Try more detailed texts and open writing tasks."
 ],
 [
  "Ưu tiên cấp độ bé đang học. Điểm luyện tập không dùng để xác định trình độ Cambridge chính thức.",
  "Choose your child's current level. The practice score is not a placement test."
 ],
 [
  "Theo dõi luyện thi",
  "Practice tracking"
 ],
 [
  "Nhật ký bài làm",
  "Attempt activity"
 ],
 [
  "Bài làm của học viên và khách đã đăng ký.",
  "Attempts by students and registered guests."
 ],
 [
  "Bài làm của học sinh trong các lớp bạn được phân công.",
  "Attempts by students in your assigned classes."
 ],
 [
  "Giờ bắt đầu và nộp bài theo giờ Việt Nam.",
  "Start and submission times are shown in Vietnam time."
 ],
 [
  "Tất cả học sinh",
  "All students"
 ],
 [
  "Tất cả trạng thái",
  "All statuses"
 ],
 [
  "Thời gian",
  "Time"
 ],
 [
  "Học viên",
  "Student"
 ],
 [
  "Bài luyện",
  "Test"
 ],
 [
  "Trạng thái",
  "Status"
 ],
 [
  "Điểm",
  "Score"
 ],
 [
  "Chi tiết",
  "Details"
 ],
 [
  "Bắt đầu",
  "Started"
 ],
 [
  "Nộp: ",
  "Submitted: "
 ],
 [
  "Khách đã đăng ký",
  "Registered guest"
 ],
 [
  "Học sinh",
  "Student"
 ],
 [
  "Giáo viên",
  "Teacher"
 ],
 [
  "Quản trị viên",
  "Administrator"
 ],
 [
  "Xem bài",
  "View attempt"
 ],
 [
  "Trang trước",
  "Previous page"
 ],
 [
  "Trang sau",
  "Next page"
 ],
 [
  "Chưa tải được nhật ký. Vui lòng thử làm mới.",
  "Unable to load activity. Please refresh."
 ],
 [
  "Chưa có bài làm phù hợp",
  "No matching attempts"
 ],
 [
  "Nhật ký sẽ cập nhật khi học viên bắt đầu hoặc nộp bài.",
  "Activity appears when a learner starts or submits a test."
 ],
 [
  "Lớp học của tôi",
  "My classes"
 ],
 [
  "Chỉ giáo viên được phân công mới xem và nhận xét bài của học sinh trong lớp.",
  "Only assigned teachers can view and review their students' work."
 ],
 [
  "Tạo tài khoản",
  "Create account"
 ],
 [
  "Tên đăng nhập",
  "Username"
 ],
 [
  "Tên / biệt danh công khai",
  "Public display name"
 ],
 [
  "Vai trò",
  "Role"
 ],
 [
  "Mật khẩu (mặc định 123)",
  "Password (default: 123)"
 ],
 [
  "Lớp học và lượt nhận xét bài viết",
  "Classes and writing review limits"
 ],
 [
  "Tên lớp",
  "Class name"
 ],
 [
  "Chưa phân công",
  "Unassigned"
 ],
 [
  "Tạo lớp",
  "Create class"
 ],
 [
  "Lớp",
  "Class"
 ],
 [
  "Thêm học sinh vào lớp",
  "Enrol student"
 ],
 [
  "Lượt nhận xét bài viết mỗi ngày cho mỗi học viên",
  "Writing reviews per student per day"
 ],
 [
  "Lưu hạn mức",
  "Save limit"
 ],
 [
  "Biệt danh",
  "Display name"
 ],
 [
  "Hoạt động",
  "Active"
 ],
 [
  "Đã khóa",
  "Inactive"
 ],
 [
  "Sửa",
  "Edit"
 ],
 [
  "Chưa có học sinh được phân công.",
  "No students assigned yet."
 ],
 [
  "Bài làm · ",
  "Attempts · "
 ],
 [
  "Sửa tài khoản ",
  "Edit account "
 ],
 [
  "Khóa tài khoản",
  "Disable account"
 ],
 [
  "Mật khẩu mới (để trống nếu không đổi)",
  "New password (leave blank to keep current)"
 ],
 [
  "Lưu",
  "Save"
 ],
 [
  "Hủy",
  "Cancel"
 ],
 [
  "Bài chưa nộp.",
  "This attempt has not been submitted."
 ],
 [
  "Không gian học tập",
  "Your learning space"
 ],
 [
  "Số điện thoại phụ huynh",
  "Parent's phone number"
 ],
 [
  "Bé hiện đang học ở cấp nào?",
  "What school level is your child in?"
 ],
 [
  "Mục tiêu học tiếng Anh hiện tại của bé là gì?",
  "What is your child's English learning goal?"
 ],
 [
  "Tên phụ huynh",
  "Parent's name"
 ],
 [
  "Khu vực sinh sống / cơ sở gần nhất",
  "Your area / nearest centre"
 ],
 [
  "Tôi muốn nhận tài khoản WeWIN VIP",
  "I would like a WeWIN VIP account"
 ],
 [
  "Độ tuổi của bé",
  "Child's age"
 ],
 [
  "Bạn có phải học viên tại WeWIN Education không?",
  "Are you a WeWIN Education student?"
 ],
 [
  "Mẫu giáo",
  "Kindergarten"
 ],
 [
  "Lớp 1–2",
  "Grades 1–2"
 ],
 [
  "Lớp 3–5",
  "Grades 3–5"
 ],
 [
  "THCS",
  "Lower secondary"
 ],
 [
  "THPT",
  "Upper secondary"
 ],
 [
  "Học tốt tiếng Anh ở trường",
  "Improve English at school"
 ],
 [
  "Cải thiện phát âm",
  "Improve pronunciation"
 ],
 [
  "Giao tiếp tự tin hơn",
  "Communicate more confidently"
 ],
 [
  "Luyện Cambridge",
  "Prepare for Cambridge"
 ],
 [
  "Luyện IELTS",
  "Prepare for IELTS"
 ],
 [
  "Chưa xác định – cần tư vấn",
  "Not sure – I need advice"
 ],
 [
  "Có",
  "Yes"
 ],
 [
  "Chưa chắc",
  "Not sure"
 ],
 [
  "Tôi là học viên của WeWIN Education",
  "I am a WeWIN Education student"
 ],
 [
  "Không phải",
  "No"
 ],
 [
  "10 chữ số, bắt đầu bằng 0",
  "10 digits, starting with 0"
 ],
 [
  "Cùng bé khám phá<br>khả năng tiếng Anh",
  "Discover your child's<br>English skills"
 ],
 [
  "Chọn đề phù hợp.<br>Luyện tập và xem kết quả ngay.",
  "Choose a suitable test.<br>Practise and see results instantly."
 ],
 [
  "Bước ",
  "Step "
 ],
 [
  "Sẵn sàng cho bài luyện?",
  "Ready for a practice test?"
 ],
 [
  "Thêm một chút về bé",
  "A little more about your child"
 ],
 [
  "Phụ huynh vui lòng điền thông tin trước khi bé bắt đầu.",
  "Please complete the registration before your child begins."
 ],
 [
  "Các thông tin dưới đây không bắt buộc, giúp WeWIN tư vấn phù hợp hơn.",
  "These optional details help WeWIN offer suitable advice."
 ],
 [
  "Quay lại",
  "Back"
 ],
 [
  "Thông tin bắt buộc",
  "Required information"
 ],
 [
  "Hoàn tất và mở bài luyện",
  "Finish and start practising"
 ],
 [
  "Đã có tài khoản WeWIN?",
  "Already have a WeWIN account?"
 ],
 [
  "WeWIN sử dụng thông tin để liên hệ tư vấn lộ trình học tiếng Anh cho bé.",
  "WeWIN uses these details to contact you about your child's English learning."
 ],
 [
  "Vui lòng hoàn thành thông tin này.",
  "Please complete this field."
 ],
 [
  "Vui lòng chọn thông tin hợp lệ.",
  "Please choose a valid option."
 ],
 [
  "Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 0.",
  "Enter a 10-digit phone number starting with 0."
 ],
 [
  "Vui lòng nhập tuổi từ 1 đến 18.",
  "Enter an age from 1 to 18."
 ],
 [
  "Đang gửi…",
  "Submitting…"
 ],
 [
  "Chưa gửi được thông tin. Vui lòng thử lại.",
  "Unable to submit. Please try again."
 ],
 [
  "Kết nối đang chậm. Thông tin vẫn được giữ; vui lòng thử lại.",
  "The connection is slow. Your details are saved; please try again."
 ],
 [
  "Tổng điểm",
  "Total score"
 ],
 [
  "khiên",
  "shields"
 ],
 [
  "câu đúng",
  "correct answers"
 ],
 [
  "điểm",
  "points"
 ],
 [
  "Đọc &amp; Viết",
  "Reading &amp; Writing"
 ],
 [
  "Nghe",
  "Listening"
 ],
 [
  "Bảng xếp hạng học sinh",
  "Student leaderboard"
 ],
 [
  "Chưa có bài xếp hạng cho đề này.",
  "No ranked attempts for this test yet."
 ],
 [
  "Không tải được bảng xếp hạng. Vui lòng thử lại sau.",
  "Leaderboard is unavailable. Please try again later."
 ],
 [
  "So sánh lần nộp đầu tiên trên cùng một đề.",
  "Compare first submitted attempts on the same practice test."
 ],
 [
  "Bảng xếp hạng lần đầu",
  "First-attempt leaderboard"
 ],
 [
  "Chỉ tính lần nộp đầu",
  "First attempt only"
 ],
 [
  "Đang tải bảng xếp hạng…",
  "Loading leaderboard…"
 ],
 [
  "Xếp theo tổng điểm giảm dần. Bằng điểm thì đồng hạng. Bài viết mở được chấm riêng.",
  "Highest total score first. Equal scores share the same rank. Open writing is assessed separately."
 ],
 [
  "Cấp độ",
  "Level"
 ],
 [
  "Đề",
  "Test"
 ],
 [
  "Hạng ",
  "Rank "
 ],
 [
  "Kết quả bài luyện",
  "Practice results"
 ],
 [
  "Chọn đề",
  "Choose a test"
 ],
 [
  "Xem kết quả của bạn.",
  "here are your results."
 ],
 [
  "Hoàn thành bài luyện",
  "Practice complete"
 ],
 [
  "Làm đề khác",
  "Choose another test"
 ],
 [
  "Luyện lại",
  "Practise again"
 ],
 [
  "Xem lại câu trả lời",
  "Review your answers"
 ],
 [
  "Câu trả lời của bạn",
  "Your answer"
 ],
 [
  "Đáp án đúng",
  "Expected answer"
 ],
 [
  "Đúng",
  "Correct"
 ],
 [
  "Chưa đúng",
  "Not correct"
 ],
 [
  "Bật chế độ sáng",
  "Switch to light mode"
 ],
 [
  "Bật chế độ tối",
  "Switch to dark mode"
 ],
 [
  "Đã bật chế độ tối",
  "Dark mode enabled"
 ],
 [
  "Đã bật chế độ sáng",
  "Light mode enabled"
 ],
 [
  "Đọc & Nghe",
  "Reading & Listening"
 ],
 [
  "Đọc & Viết",
  "Reading & Writing"
 ],
 [
  "Đọc",
  "Reading"
 ],
 [
  "trên",
  "across"
 ],
 [
  "Tất cả học viên",
  "All students"
 ],
 [
  "Tất cả bài làm",
  "All attempts"
 ],
 [
  "Đang làm bài",
  "In progress"
 ],
 [
  "Khách",
  "Guest"
 ],
 [
  "Giờ bắt đầu và nộp bài theo giờ Việt Nam.",
  "Start and submission times are shown in Vietnam time."
 ],
 [
  "Đang tải nhật ký…",
  "Loading activity…"
 ],
 [
  "Đang gửi thông tin…",
  "Submitting your details…"
 ],
 [
  "Chưa xác nhận được đăng ký. Hãy thử lại.",
  "We could not confirm your registration. Please try again."
 ],
 [
  "Tài khoản hoặc mật khẩu không đúng.",
  "Incorrect username or password."
 ],
 [
  "Không thể kết nối. Vui lòng thử lại.",
  "The request could not be completed."
 ],
 [
  "Lưu mật khẩu mới",
  "Save new password"
 ],
 [
  "Mật khẩu hiện tại",
  "Current password"
 ],
 [
  "Mật khẩu mới",
  "New password"
 ],
 [
  "Đổi mật khẩu tạm",
  "Change your temporary password"
 ],
 [
  "Chọn mật khẩu từ 3 ký tự trước khi dùng tài khoản.",
  "Choose a password of at least 3 characters before using your account."
 ],
 [
  "Nộp bài luyện",
  "Submit practice"
 ],
 [
  "Phần trước",
  "Previous part"
 ],
 [
  "Phần tiếp",
  "Next part"
 ],
 [
  "Câu trả lời được lưu tự động.",
  "Your answers are saved automatically."
 ],
 [
  "Đã lưu trên thiết bị",
  "Saved on this device"
 ],
 [
  "Đang mở bài…",
  "Opening your attempt…"
 ],
 [
  "Kết quả chưa có.",
  "Your result is not available yet."
 ],
 [
  "Dựa trên câu chấm tự động. Bài viết mở được chấm riêng.",
  "Shields are based on automatically marked answers. Open writing is assessed separately."
 ],
 [
  "Đã lưu",
  "Saved"
 ],
 [
  "Đang lưu…",
  "Saving…"
 ],
 [
  "đây là kết quả của bạn.",
  "here are your results."
 ],
 [
  "Đây là kết quả của bạn.",
  "Here are your results."
 ],
 [
  "Lần nộp đầu của đề này. Chỉ dành cho tài khoản học sinh.",
  "First submitted attempt for this test. Registered students only."
 ],
 [
  "Luyện Đọc và Nghe với tranh và audio.",
  "Practise Reading & Listening with pictures and audio."
 ],
 [
  "câu được chấm tự động",
  "automatically marked questions"
 ],
 [
  "câu hỏi",
  "questions"
 ],
 [
  "Bạn có thể tạm dừng và nghe lại.",
  "You can pause and listen again."
 ],
 [
  "Trả lời câu hỏi, nối tên và tô màu vào tranh.",
  "Answer the questions, draw lines and colour in the picture."
 ],
 [
  "Lần nộp đầu được dùng để xếp hạng học sinh.",
  "Your first submitted attempt is used for the student leaderboard."
 ],
 [
  "Bắt đầu luyện tập",
  "Start practice"
 ],
 [
  "Xem điểm và khiên sau khi nộp bài.",
  "See your score and shields after submitting your practice."
 ],
 [
  "Bài viết mở được chấm riêng.",
  "Open writing is assessed separately."
 ],
 [
  "Lưu mật khẩu mới",
  "Save new password"
 ],
 [
  "Bật để phát audio",
  "Play audio"
 ],
 [
  "Tạm dừng audio",
  "Pause audio"
 ],
 [
  "Nghe lại từ đầu",
  "Listen from the start"
 ],
 [
  "Chưa tải được kết quả. Vui lòng thử lại sau.",
  "Could not load your results. Please try again shortly."
 ],
 [
  "Chọn",
  "Choose"
 ],
 [
  "Xem kết quả của bạn",
  "View your results"
 ],
 [
  "Chọn một đề phù hợp. Bài đang làm và kết quả sẽ được lưu tại đây.",
  "Choose a suitable test. Your drafts and results will be saved here."
 ],
 [
  "Khám phá đề luyện",
  "Explore practice tests"
 ],
 [
  "Khách dùng thử",
  "Guest trial"
 ],
 [
  "Quyền khách 24 giờ",
  "24-hour guest access"
 ],
 [
  "Hết hạn lúc",
  "Expires at"
 ],
 [
  "Không hoạt động 3 giờ sẽ cần đăng nhập lại.",
  "Sign in again after 3 hours without activity."
 ],
 [
  "Đăng nhập tài khoản khác",
  "Sign in with another account"
 ],
 [
  "Tên đăng nhập hoặc SĐT khách",
  "Username or guest phone number"
 ],
 [
  "Đăng ký quyền khách 24 giờ",
  "Register for 24-hour guest access"
 ],
 [
  "Khách dùng số điện thoại đã đăng ký và mật khẩu 123. Quyền làm bài hết hạn sau 24 giờ; không hoạt động 3 giờ sẽ cần đăng nhập lại.",
  "Guests sign in with their registered phone number and password 123. Access expires after 24 hours; sign in again after 3 hours without activity."
 ],
 [
  "Quyền khách có hiệu lực 24 giờ. Không hoạt động 3 giờ sẽ hết phiên. Đăng nhập lại bằng SĐT đã đăng ký, mật khẩu 123.",
  "Guest access lasts 24 hours. Sessions expire after 3 hours without activity. Sign in again with your registered phone number and password 123."
 ],
 [
  "Quyền làm bài 24 giờ đã hết hạn. Vui lòng đăng ký lại.",
  "Your 24-hour guest access has expired. Please register again."
 ],
 [
  "Phiên khách đã hết hạn. Đăng nhập lại bằng số điện thoại đã đăng ký.",
  "Your guest session has expired. Sign in with your registered phone number."
 ],
 [
  "Phiên khách đã hết hạn. Vui lòng đăng nhập lại.",
  "Your guest session has expired. Sign in again."
 ],
["Tài liệu luyện tập", "Practice materials"],
["Toàn bộ 10 đề PDF", "All 10 question papers"],
["Bản nghe đầy đủ", "Full Listening recording"],
["Speaking · Thảo luận theo cặp", "Speaking · Partner discussion"],
["Luyện A2 Key for Schools.", "Practise A2 Key for Schools."]
];
const lookup=new Map();
for(const [vi,en] of pairs){lookup.set(vi,{vi,en});lookup.set(en,{vi,en});}
let language='vi';
try { if(localStorage.getItem('wewin-language')==='en')language='en'; } catch {}
const listeners=new Set();
export const getLanguage=()=>language;
export const t=value=>lookup.get(value)?.[language]??value;
const escapeRegex=value=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const pattern=new RegExp([...lookup.keys()].sort((a,b)=>b.length-a.length).map(escapeRegex).join('|'),'gu');
export function ui(strings,...values){
 let inTag=false,output='';
 for(let i=0;i<strings.length;i++){
  let text='';
  const flush=()=>{output+=inTag?text:text.replace(pattern,match=>t(match));text='';};
  for(const char of strings[i]){
   if(char==='<'){flush();inTag=true;text+=char;}
   else if(char==='>'){text+=char;flush();inTag=false;}
   else text+=char;
  }
  flush();if(i<values.length)output+=values[i];
 }
 return output;
}
export function setLanguage(value){
 if(!['vi','en'].includes(value))return;
 language=value;
 try{localStorage.setItem('wewin-language',value);}catch{}
 if(typeof document!=='undefined'){document.documentElement.lang=value;document.title=value==='en'?'English Practice | WeWIN Education':'Luyện thi tiếng Anh | WeWIN Education';}
 for(const listener of listeners)listener();
}
export function onLanguageChange(listener){listeners.add(listener);return ()=>listeners.delete(listener);}
export function languageButton(){
 const label=language==='vi'?'Switch to English':'Chuyển sang tiếng Việt';
 return `<button class="btn ghost language-toggle" type="button" data-action="ui-language" aria-label="${label}" title="${label}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6h14M5 18h14"/></svg><span lang="${language}">${language.toUpperCase()}</span></button>`;
}

if(typeof document!=='undefined'){document.documentElement.lang=language;document.title=language==='en'?'English Practice | WeWIN Education':'Luyện thi tiếng Anh | WeWIN Education';}
