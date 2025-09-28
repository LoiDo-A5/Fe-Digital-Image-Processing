import React from 'react';
import PrivateRoute from '@/commons/PrivateRoute';
import { Box, Typography } from '@mui/material';
import backgroundImage from "../images/background2.jpg";

const HomePage: React.FC = () => {
    return (
        <PrivateRoute>
            <Box sx={{
                minHeight: "100vh",
                width: "100%",
                paddingTop: 8,
                paddingRight: 2.5,
                paddingLeft: 2.5,
                backgroundImage: `url(${backgroundImage.src})`,
                backgroundSize: "cover",
                backgroundPosition: "center",
                backgroundRepeat: "no-repeat",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
            }}>
                <Typography variant="h3" component="h1" sx={{ 
                    color: "white", 
                    textAlign: "center",
                    backgroundColor: "rgba(0, 0, 0, 0.5)",
                    padding: 3,
                    borderRadius: 2
                }}>
                    Trang Chủ
                </Typography>
                <Typography variant="h6" component="p" sx={{ 
                    color: "white", 
                    textAlign: "center",
                    marginTop: 2,
                    backgroundColor: "rgba(0, 0, 0, 0.3)",
                    padding: 2,
                    borderRadius: 1
                }}>
                    Chào mừng bạn đến với hệ thống
                </Typography>
            </Box>
        </PrivateRoute>
    );
};

export default HomePage;
